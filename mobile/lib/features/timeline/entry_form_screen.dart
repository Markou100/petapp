import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/api_client.dart';
import '../../core/api_errors.dart';
import '../../core/authed_image.dart';
import '../../core/navigation.dart';
import '../pets/pet_model.dart';
import 'timeline_api.dart';
import 'timeline_models.dart';
import '../reminders/reminders_store.dart' show refreshReminders;

/// One timeline entry: a form for owners, the same fields read-only for carers.
class EntryFormScreen extends StatefulWidget {
  final Pet pet;

  /// The entry being changed, or null for a new one.
  final TimelineEntry? entry;

  /// The type a new entry starts as.
  final String? initialType;

  const EntryFormScreen({super.key, required this.pet, this.entry, this.initialType});

  @override
  State<EntryFormScreen> createState() => _EntryFormScreenState();
}

class _EntryFormScreenState extends State<EntryFormScreen> {
  late TimelineEntry? _entry = widget.entry;
  late String _type = widget.entry?.type ?? widget.initialType ?? 'note';
  late DateTime _date = widget.entry?.date ?? DateUtils.dateOnly(DateTime.now());
  late DateTime? _nextDue = widget.entry?.nextDue;
  late final _title = TextEditingController(text: widget.entry?.title);
  late final _notes = TextEditingController(text: widget.entry?.notes);
  late final _weight = TextEditingController(text: _weightText(widget.entry?.weightKg));

  final _formKey = GlobalKey<FormState>();
  bool _busy = false;
  String? _error;

  bool get _canEdit => widget.pet.isOwner;

  /// Fields can be changed by an owner, and not while a request is on its way.
  bool get _unlocked => _canEdit && !_busy;

  static String _weightText(double? kg) => kg == null ? '' : kg.toString().replaceAll(RegExp(r'\.0$'), '');

  EntryProblem? get _problem => entryProblem(
        type: _type,
        date: _date,
        title: _title.text,
        weightKg: _weight.text,
        nextDue: _nextDue,
      );

  Future<void> _run(Future<void> Function() action) async {
    final l10n = AppLocalizations.of(context);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } catch (e) {
      if (mounted) setState(() => _error = errorText(l10n, e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _save() async {
    final valid = _formKey.currentState!.validate();
    if (_problem == EntryProblem.nextDueBeforeDate) {
      setState(() => _error = AppLocalizations.of(context).nextDueBeforeDate);
      return;
    }
    if (!valid || _problem != null) return;

    final body = entryRequest(
      type: _type,
      date: _date,
      title: _title.text,
      notes: _notes.text,
      weightKg: _weight.text,
      nextDue: _nextDue,
    );

    await _run(() async {
      if (_entry == null) {
        final created = await TimelineApi.create(widget.pet.id, body);
        // Stay on the entry so files can be added to it.
        if (mounted) {
          setState(() {
            _entry = created;
            _type = created.type;
          });
          // A next-due date makes or moves a reminder; the phone reschedules from the new list.
          refreshReminders(context);
        }
      } else {
        await TimelineApi.update(_entry!.id, body..remove('type'));
        if (mounted) {
          refreshReminders(context);
          popIfCurrent(context);
        }
      }
    });
  }

  Future<void> _delete() async {
    final l10n = AppLocalizations.of(context);
    final danger = Theme.of(context).colorScheme.error;
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.deleteEntry),
        content: Text(l10n.deleteEntryConfirm),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(l10n.cancel)),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(l10n.delete, style: TextStyle(color: danger)),
          ),
        ],
      ),
    );
    if (ok != true) return;
    await _run(() async {
      await TimelineApi.delete(_entry!.id);
      if (mounted) {
        refreshReminders(context);
        popIfCurrent(context);
      }
    });
  }

  Future<void> _addFile() async {
    final l10n = AppLocalizations.of(context);
    final source = await showModalBottomSheet<String>(
      context: context,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.camera_alt),
              title: Text(l10n.camera),
              onTap: () => Navigator.pop(context, 'camera'),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library),
              title: Text(l10n.gallery),
              onTap: () => Navigator.pop(context, 'gallery'),
            ),
            ListTile(
              leading: const Icon(Icons.picture_as_pdf_outlined),
              title: Text(l10n.filePdf),
              onTap: () => Navigator.pop(context, 'pdf'),
            ),
          ],
        ),
      ),
    );
    if (source == null) return;

    await _run(() async {
      String? path;
      if (source == 'pdf') {
        final picked = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['pdf']);
        path = picked?.files.single.path;
      } else {
        final picked = await ImagePicker().pickImage(
          source: source == 'camera' ? ImageSource.camera : ImageSource.gallery,
          maxWidth: 2000,
          imageQuality: 85,
        );
        path = picked?.path;
      }
      if (path == null) return;
      final updated = await TimelineApi.attach(_entry!.id, File(path));
      if (mounted) setState(() => _entry = updated);
    });
  }

  Future<void> _removeFile(TimelineFile file) => _run(() async {
        await TimelineApi.detach(_entry!.id, file.id);
        final entries = await TimelineApi.list(widget.pet.id);
        final fresh = entries.where((e) => e.id == _entry!.id);
        if (mounted && fresh.isNotEmpty) setState(() => _entry = fresh.first);
      });

  Future<void> _openFile(TimelineFile file) async {
    if (file.isImage) {
      await showDialog<void>(
        context: context,
        builder: (context) => Dialog.fullscreen(
          child: Stack(
            children: [
              Positioned.fill(
                child: InteractiveViewer(
                  child: AuthedImage(file.url, fit: BoxFit.contain, placeholder: const Center(child: Icon(Icons.image))),
                ),
              ),
              Positioned(
                top: 8,
                right: 8,
                child: SafeArea(
                  child: IconButton.filledTonal(icon: const Icon(Icons.close), onPressed: () => Navigator.pop(context)),
                ),
              ),
            ],
          ),
        ),
      );
      return;
    }
    // Anything else is fetched with the session and handed to the phone to open or share.
    await _run(() async {
      final bytes = await ApiClient.download(file.url);
      final dir = await getTemporaryDirectory();
      final safeName = (file.name ?? 'file.pdf').replaceAll(RegExp(r'[^A-Za-z0-9._-]'), '_');
      final local = File('${dir.path}/$safeName');
      await local.writeAsBytes(bytes);
      try {
        await SharePlus.instance.share(ShareParams(files: [XFile(local.path)]));
      } finally {
        // Health documents do not stay in the phone's temporary folder.
        if (await local.exists()) await local.delete();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final dateFormat = DateFormat.yMMMd(Localizations.localeOf(context).toLanguageTag());
    final isNew = _entry == null;

    // The range always includes the date already on the entry, whatever it is.
    Future<DateTime?> pickDay(DateTime initial, {bool future = false}) {
      final today = DateUtils.dateOnly(DateTime.now());
      var first = DateTime(1990);
      var last = future ? DateTime(today.year + 5, today.month, today.day) : today;
      if (initial.isBefore(first)) first = initial;
      if (initial.isAfter(last)) last = initial;
      return showDatePicker(context: context, initialDate: initial, firstDate: first, lastDate: last);
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(isNew ? l10n.addEntry : (_canEdit ? l10n.editEntry : typeName(l10n, _type))),
        actions: [
          if (_canEdit && !isNew)
            IconButton(icon: const Icon(Icons.delete_outline), tooltip: l10n.deleteEntry, onPressed: _busy ? null : _delete),
        ],
      ),
      body: Form(
        key: _formKey,
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (_busy) const LinearProgressIndicator(),
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Text(l10n.timelineDisclaimer, style: theme.textTheme.bodySmall),
              ),
              DropdownButtonFormField<String>(
                key: const Key('entry-type'),
                initialValue: _type,
                decoration: InputDecoration(labelText: l10n.entryType),
                items: [
                  for (final type in entryTypes) DropdownMenuItem(value: type, child: Text(typeName(l10n, type))),
                ],
                // The kind of an entry is chosen once, when it is created.
                onChanged: isNew && _unlocked ? (v) => setState(() => _type = v!) : null,
              ),
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(l10n.entryDate),
                subtitle: Text(dateFormat.format(_date)),
                trailing: const Icon(Icons.calendar_today),
                enabled: _unlocked,
                onTap: () async {
                  final picked = await pickDay(_date);
                  if (picked != null) setState(() => _date = picked);
                },
              ),
              if (_type == 'weight')
                TextFormField(
                  key: const Key('entry-weight'),
                  controller: _weight,
                  enabled: !_busy,
                  readOnly: !_canEdit,
                  decoration: InputDecoration(labelText: l10n.weightKg),
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  validator: (v) => parseWeight(v) == null ? l10n.weightInvalid : null,
                )
              else
                TextFormField(
                  key: const Key('entry-title'),
                  controller: _title,
                  enabled: !_busy,
                  // Read-only, not disabled: a carer must still be able to scroll and select the text.
                  readOnly: !_canEdit,
                  maxLines: _canEdit ? 1 : null,
                  maxLength: 200,
                  decoration: InputDecoration(labelText: l10n.entryTitle, counterText: ''),
                  textCapitalization: TextCapitalization.sentences,
                  validator: (v) => (v ?? '').trim().isEmpty ? l10n.fieldRequired : null,
                ),
              const SizedBox(height: 16),
              TextFormField(
                key: const Key('entry-notes'),
                controller: _notes,
                enabled: !_busy,
                readOnly: !_canEdit,
                // An owner types in a small box; a carer reads the whole text.
                minLines: _canEdit ? 4 : 1,
                maxLines: _canEdit ? 4 : null,
                maxLength: 5000,
                decoration: InputDecoration(labelText: l10n.notes, counterText: ''),
                textCapitalization: TextCapitalization.sentences,
              ),
              if (typeHasNextDue(_type))
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(l10n.nextDue),
                  subtitle: Text(_nextDue == null ? l10n.notSet : dateFormat.format(_nextDue!)),
                  enabled: _unlocked,
                  trailing: _nextDue != null && _unlocked
                      ? IconButton(
                          icon: const Icon(Icons.clear),
                          tooltip: l10n.clear,
                          onPressed: () => setState(() => _nextDue = null),
                        )
                      : const Icon(Icons.event),
                  onTap: () async {
                    final picked = await pickDay(_nextDue ?? _date, future: true);
                    if (picked != null) setState(() => _nextDue = picked);
                  },
                ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
              ],
              if (_canEdit) ...[
                const SizedBox(height: 16),
                FilledButton(onPressed: _busy ? null : _save, child: Text(l10n.save)),
              ],
              const Divider(height: 40),
              Text(l10n.files, style: theme.textTheme.titleSmall),
              if (isNew)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(l10n.saveFirstToAddFiles, style: theme.textTheme.bodySmall),
                )
              else ...[
                for (final file in _entry!.files)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(file.isImage ? Icons.image_outlined : Icons.picture_as_pdf_outlined),
                    title: Text(file.name ?? file.mime, maxLines: 1, overflow: TextOverflow.ellipsis),
                    onTap: _busy ? null : () => _openFile(file),
                    trailing: _canEdit
                        ? IconButton(
                            icon: const Icon(Icons.close),
                            tooltip: l10n.removeMember,
                            onPressed: _busy ? null : () => _removeFile(file),
                          )
                        : null,
                  ),
                if (_canEdit)
                  Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton.icon(
                      onPressed: _busy ? null : _addFile,
                      icon: const Icon(Icons.attach_file),
                      label: Text(l10n.addFile),
                    ),
                  ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  @override
  void dispose() {
    _title.dispose();
    _notes.dispose();
    _weight.dispose();
    super.dispose();
  }
}
