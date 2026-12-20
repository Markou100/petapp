import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:petapp/l10n/app_localizations.dart';

import '../../core/app_icon.dart';
import '../../core/app_theme.dart';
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

    final look = lookOf(reminder.type);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 5, 16, 5),
      child: Material(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        child: InkWell(
          borderRadius: BorderRadius.circular(20),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
            child: Row(
              children: [
                IconBadge(look.icon, tint: overdue ? AppColors.tintRed : look.tint),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(reminder.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.titleMedium),
                      const SizedBox(height: 2),
                      Text(lines.join('\n'), style: theme.textTheme.bodySmall?.copyWith(color: overdue ? theme.colorScheme.error : null)),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                // Large, and on the side the thumb reaches.
                SizedBox(
                  width: 52,
                  height: 52,
                  child: IconButton.outlined(
                    icon: const Icon(Icons.check_circle_outline),
                    iconSize: 26,
                    color: AppColors.green,
                    style: IconButton.styleFrom(side: const BorderSide(color: AppColors.green, width: 2)),
                    tooltip: reminder.type == 'food' ? l10n.remNewBag : l10n.remDone,
                    onPressed: onDone,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
