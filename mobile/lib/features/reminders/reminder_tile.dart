import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:petapp/l10n/app_localizations.dart';

import 'reminder_models.dart';

/// One reminder in a list: what, for which pet, when, and a button to mark it done.
class ReminderTile extends StatelessWidget {
  final Reminder reminder;
  final bool overdue;
  final bool showPet;
  final VoidCallback? onDone;
  final VoidCallback? onTap;

  const ReminderTile({
    super.key,
    required this.reminder,
    this.overdue = false,
    this.showPet = true,
    this.onDone,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final locale = Localizations.localeOf(context).toLanguageTag();
    final due = reminder.dueMoment;
    final when = due == null ? '' : '${DateFormat.MMMEd(locale).format(due)} · ${DateFormat.Hm(locale).format(due)}';
    final repeat = repeatText(l10n, reminder);

    final lines = [
      [if (showPet && reminder.petName.isNotEmpty) reminder.petName, when].join(' · '),
      if (reminder.type == 'food' && reminder.runsOutOn != null)
        l10n.remRunsOutOn(DateFormat.MMMd(locale).format(reminder.runsOutOn!)),
      if (repeat != null) repeat,
    ];

    return ListTile(
      leading: CircleAvatar(
        backgroundColor: overdue ? theme.colorScheme.errorContainer : theme.colorScheme.secondaryContainer,
        child: Icon(
          reminderTypeIcon(reminder.type),
          color: overdue ? theme.colorScheme.onErrorContainer : theme.colorScheme.onSecondaryContainer,
        ),
      ),
      title: Text(reminder.title, maxLines: 1, overflow: TextOverflow.ellipsis),
      subtitle: Text(lines.join('\n')),
      isThreeLine: lines.length > 1,
      onTap: onTap,
      trailing: IconButton(
        icon: const Icon(Icons.check_circle_outline),
        tooltip: reminder.type == 'food' ? l10n.remNewBag : l10n.remDone,
        onPressed: onDone,
      ),
    );
  }
}
