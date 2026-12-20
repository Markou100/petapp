import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:petapp/l10n/app_localizations.dart';

import '../../core/api_errors.dart';
import '../pets/pet_model.dart';
import 'entry_form_screen.dart';
import 'timeline_api.dart';
import 'timeline_models.dart';
import 'weight_chart.dart';

/// Everything recorded about one pet, newest first.
class TimelineScreen extends StatefulWidget {
  final Pet pet;

  const TimelineScreen({super.key, required this.pet});

  @override
  State<TimelineScreen> createState() => _TimelineScreenState();
}

class _TimelineScreenState extends State<TimelineScreen> {
  List<TimelineEntry> _entries = [];
  bool _isLoading = true;
  String? _error;

  /// null shows every type.
  String? _filter;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final entries = await TimelineApi.list(widget.pet.id);
      if (!mounted) return;
      setState(() {
        _entries = entries;
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = errorText(AppLocalizations.of(context), e));
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _open({TimelineEntry? entry}) async {
    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => EntryFormScreen(pet: widget.pet, entry: entry, initialType: _filter),
      ),
    );
    if (mounted) _load();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final locale = Localizations.localeOf(context).toLanguageTag();
    final dateFormat = DateFormat.yMMMd(locale);
    final number = NumberFormat.decimalPattern(locale);

    final shown = _filter == null ? _entries : _entries.where((e) => e.type == _filter).toList();
    final weights = [
      for (final e in _entries)
        if (e.type == 'weight' && e.weightKg != null) WeightPoint(e.date, e.weightKg!),
    ];

    Widget chip(String? type, String label) => Padding(
          padding: const EdgeInsets.only(right: 8),
          child: ChoiceChip(
            label: Text(label),
            selected: _filter == type,
            onSelected: (_) => setState(() => _filter = type),
          ),
        );

    Widget tile(TimelineEntry entry) {
      final isWeight = entry.type == 'weight';
      final title = isWeight ? l10n.weightValueKg(number.format(entry.weightKg ?? 0)) : (entry.title ?? '');
      final details = [
        dateFormat.format(entry.date),
        if (!isWeight) typeName(l10n, entry.type),
        if (entry.nextDue != null) l10n.nextDueOn(dateFormat.format(entry.nextDue!)),
      ].join(' · ');
      return ListTile(
        leading: CircleAvatar(
          backgroundColor: theme.colorScheme.secondaryContainer,
          child: Icon(typeIcon(entry.type), color: theme.colorScheme.onSecondaryContainer),
        ),
        title: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis),
        subtitle: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(details),
            if (entry.notes != null) Text(entry.notes!, maxLines: 1, overflow: TextOverflow.ellipsis),
          ],
        ),
        trailing: entry.files.isEmpty
            ? null
            : Row(
                mainAxisSize: MainAxisSize.min,
                children: [const Icon(Icons.attach_file, size: 18), Text('${entry.files.length}')],
              ),
        onTap: () => _open(entry: entry),
      );
    }

    Widget body;
    if (_isLoading) {
      body = const Center(child: CircularProgressIndicator());
    } else if (_error != null && _entries.isEmpty) {
      body = Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_error!)));
    } else {
      body = RefreshIndicator(
        onRefresh: _load,
        // Rows are built as they scroll into view: a record can run to hundreds of entries.
        child: ListView.builder(
          padding: const EdgeInsets.only(bottom: 96),
          itemCount: shown.length + 1,
          itemBuilder: (context, index) {
            if (index > 0) return tile(shown[index - 1]);
            return Column(mainAxisSize: MainAxisSize.min, children: [
              if (_filter == 'weight') WeightChart(points: weights),
              if (shown.isEmpty)
                Padding(
                  padding: const EdgeInsets.all(32),
                  child: Center(child: Text(l10n.noEntriesYet)),
                ),
            ]);
          },
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: Text('${l10n.timeline} · ${widget.pet.name}'),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(92),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Text(l10n.timelineDisclaimer, style: theme.textTheme.bodySmall),
              ),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                child: Row(
                  children: [
                    chip(null, l10n.typeAll),
                    for (final type in entryTypes) chip(type, typeName(l10n, type)),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
      body: body,
      floatingActionButton: widget.pet.isOwner
          ? FloatingActionButton.extended(
              onPressed: _open,
              icon: const Icon(Icons.add),
              label: Text(l10n.addEntry),
            )
          : null,
    );
  }
}
