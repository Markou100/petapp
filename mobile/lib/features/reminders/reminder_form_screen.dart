import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:provider/provider.dart';

import '../../core/api_errors.dart';
import '../../core/navigation.dart';
import '../pets/pet_model.dart';
import 'reminder_models.dart';
import 'reminders_api.dart';
import 'reminders_store.dart';

/// The form for a new reminder on [pet], or for changing one.
class ReminderFormScreen extends StatefulWidget {
  final Pet pet;
  final Reminder? reminder;

  const ReminderFormScreen({super.key, required this.pet, this.reminder});

  @override
  State<ReminderFormScreen> createState() => _ReminderFormScreenState();
}

class _ReminderFormScreenState extends State<ReminderFormScreen> {
  final _formKey = GlobalKey<FormState>();
  late String _type = widget.reminder?.type ?? 'custom';
  late final _title = TextEditingController(text: widget.reminder?.title);
  late final _notes = TextEditingController(text: widget.reminder?.notes);
  late DateTime _date = widget.reminder?.nextDue ?? DateUtils.dateOnly(DateTime.now());
  late TimeOfDay _time = TimeOfDay(hour: widget.reminder?.hour ?? 9, minute: widget.reminder?.minute ?? 0);
  late String _repeat = widget.reminder?.repeatKind ?? 'none';
  late final _repeatEvery = TextEditingController(text: widget.reminder?.repeatEvery?.toString());
  late final _bag = TextEditingController(text: _kg(widget.reminder?.foodBagGrams));
  late final _portion = TextEditingController(text: widget.reminder?.foodDailyGrams?.toString());
  late final _daysBefore = TextEditingController(text: (widget.reminder?.remindDaysBefore ?? 3).toString());

  /// Whether the title is still the one we filled in from the type.
  bool _titleIsDefault = false;
  bool _busy = false;
  String? _error;

  bool get _isNew => widget.reminder == null;
  bool get _linked => widget.reminder?.linked ?? false;

  static String _kg(int? grams) => grams == null ? '' : (grams / 1000).toString().replaceAll(RegExp(r'\.0$'), '');

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_isNew && _title.text.isEmpty && _type != 'custom') _fillTitle();
  }

  void _fillTitle() {
    _title.text = reminderTypeName(AppLocalizations.of(context), _type);
    _titleIsDefault = true;
  }

  void _setType(String type) {
    setState(() {
      _type = type;
      // Offer the type's name as the title unless the person wrote their own.
      if (_title.text.trim().isEmpty || _titleIsDefault) {
        if (type == 'custom') {
          _title.clear();
          _titleIsDefault = false;
        } else {
          _fillTitle();
        }
      }
    });
  }

  String? _problemText(AppLocalizations l10n, ReminderProblem? problem) {
    switch (problem) {
      case ReminderProblem.titleNeeded:
        return l10n.fieldRequired;
      case ReminderProblem.bagNeeded:
        return l10n.remBagInvalid;
      case ReminderProblem.portionNeeded:
        return l10n.remPortionInvalid;
      case ReminderProblem.portionAboveBag:
        return l10n.remPortionAboveBag;
      case ReminderProblem.repeatDaysNeeded:
        return l10n.remRepeatDaysInvalid;
      case null:
        return null;
    }
  }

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
    final l10n = AppLocalizations.of(context);
    final store = context.read<RemindersStore>();
    final problem = reminderProblem(
      type: _type,
      title: _title.text,
      bagKg: _bag.text,
      dailyGrams: _portion.text,
      repeatKind: _repeat,
      repeatEvery: _repeatEvery.text,
    );
    if (problem != null) {
      _formKey.currentState!.validate();
      setState(() => _error = _problemText(l10n, problem));
      return;
    }

    var body = reminderRequest(
      type: _type,
      title: _title.text,
      notes: _notes.text,
      hour: _time.hour,
      minute: _time.minute,
      nextDue: _date,
      repeatKind: _repeat,
      repeatEvery: _repeatEvery.text,
      bagKg: _bag.text,
      dailyGrams: _portion.text,
      remindDaysBefore: _daysBefore.text,
    );
    if (_linked) {
      // Its date and name follow the timeline entry; only these can change here.
      body = {'notes': body['notes'], 'time_of_day': body['time_of_day']};
    }

    await _run(() async {
      if (_isNew) {
        await RemindersApi.create(widget.pet.id, body);
      } else {
        // Only what was changed here is sent.
        final changes = reminderChanges(widget.reminder!, body);
        if (changes.isNotEmpty) await RemindersApi.update(widget.reminder!.id, changes);
      }
      // Saved: the form closes at once and the list catches up behind it.
      unawaited(store.load());
      if (mounted) popIfCurrent(context);
    });
  }

  Future<void> _delete() async {
    final store = context.read<RemindersStore>();
    await _run(() async {
      await RemindersApi.delete(widget.reminder!.id);
      unawaited(store.load());
      if (mounted) popIfCurrent(context);
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final locale = Localizations.localeOf(context).toLanguageTag();
    final isFood = _type == 'food';
    final digits = [FilteringTextInputFormatter.digitsOnly];

    return Scaffold(
      appBar: AppBar(
        title: Text('${_isNew ? l10n.remAdd : l10n.remEdit} · ${widget.pet.name}'),
        actions: [
          if (!_isNew && !_linked)
            IconButton(icon: const Icon(Icons.delete_outline), tooltip: l10n.remDelete, onPressed: _busy ? null : _delete),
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
              if (_linked)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Text(l10n.remLinkedHint, style: theme.textTheme.bodySmall),
                ),
              DropdownButtonFormField<String>(
                key: const Key('reminder-type'),
                initialValue: _type,
                decoration: InputDecoration(labelText: l10n.entryType),
                items: [
                  for (final type in reminderTypes)
                    DropdownMenuItem(value: type, child: Text(reminderTypeName(l10n, type))),
                ],
                onChanged: _isNew && !_busy ? (v) => _setType(v!) : null,
              ),
              const SizedBox(height: 16),
              TextFormField(
                key: const Key('reminder-title'),
                controller: _title,
                enabled: !_busy && !_linked,
                maxLength: 200,
                decoration: InputDecoration(labelText: l10n.entryTitle, counterText: ''),
                textCapitalization: TextCapitalization.sentences,
                onChanged: (_) => _titleIsDefault = false,
                validator: (v) => (v ?? '').trim().isEmpty ? l10n.fieldRequired : null,
              ),
              if (isFood) ...[
                const SizedBox(height: 16),
                TextFormField(
                  key: const Key('reminder-bag'),
                  controller: _bag,
                  enabled: !_busy,
                  decoration: InputDecoration(labelText: l10n.remBagKg),
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  validator: (v) => bagGrams(v) == null ? l10n.remBagInvalid : null,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  key: const Key('reminder-portion'),
                  controller: _portion,
                  enabled: !_busy,
                  decoration: InputDecoration(labelText: l10n.remPortionGrams),
                  keyboardType: TextInputType.number,
                  inputFormatters: digits,
                  validator: (v) => (wholeNumber(v) ?? 0) < 1 ? l10n.remPortionInvalid : null,
                ),
                const SizedBox(height: 16),
                TextFormField(
                  controller: _daysBefore,
                  enabled: !_busy,
                  decoration: InputDecoration(labelText: l10n.remDaysBefore),
                  keyboardType: TextInputType.number,
                  inputFormatters: digits,
                ),
              ] else ...[
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(l10n.remFirstDate),
                  subtitle: Text(DateFormat.yMMMEd(locale).format(_date)),
                  trailing: const Icon(Icons.calendar_today),
                  enabled: !_busy && !_linked,
                  onTap: () async {
                    final today = DateUtils.dateOnly(DateTime.now());
                    var first = DateTime(today.year - 1, today.month, today.day);
                    var last = DateTime(today.year + 5, today.month, today.day);
                    if (_date.isBefore(first)) first = _date;
                    if (_date.isAfter(last)) last = _date;
                    final picked = await showDatePicker(context: context, initialDate: _date, firstDate: first, lastDate: last);
                    if (picked != null) setState(() => _date = picked);
                  },
                ),
                DropdownButtonFormField<String>(
                  key: const Key('reminder-repeat'),
                  initialValue: _repeat,
                  decoration: InputDecoration(labelText: l10n.remRepeat),
                  items: [
                    for (final kind in repeatKinds) DropdownMenuItem(value: kind, child: Text(repeatName(l10n, kind))),
                  ],
                  onChanged: _busy || _linked ? null : (v) => setState(() => _repeat = v!),
                ),
                if (_repeat == 'every_n_days') ...[
                  const SizedBox(height: 16),
                  TextFormField(
                    controller: _repeatEvery,
                    enabled: !_busy,
                    decoration: InputDecoration(labelText: l10n.remRepeatDays),
                    keyboardType: TextInputType.number,
                    inputFormatters: digits,
                    validator: (v) {
                      final days = wholeNumber(v);
                      return days == null || days < 1 || days > 365 ? l10n.remRepeatDaysInvalid : null;
                    },
                  ),
                ],
              ],
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(l10n.remTime),
                subtitle: Text(_time.format(context)),
                trailing: const Icon(Icons.schedule),
                enabled: !_busy,
                onTap: () async {
                  final picked = await showTimePicker(context: context, initialTime: _time);
                  if (picked != null) setState(() => _time = picked);
                },
              ),
              TextFormField(
                key: const Key('reminder-notes'),
                controller: _notes,
                enabled: !_busy,
                maxLines: 3,
                maxLength: 2000,
                decoration: InputDecoration(labelText: l10n.notes, counterText: ''),
                textCapitalization: TextCapitalization.sentences,
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
              ],
              const SizedBox(height: 16),
              FilledButton(onPressed: _busy ? null : _save, child: Text(l10n.save)),
            ],
          ),
        ),
      ),
    );
  }

  @override
  void dispose() {
    for (final c in [_title, _notes, _repeatEvery, _bag, _portion, _daysBefore]) {
      c.dispose();
    }
    super.dispose();
  }
}
