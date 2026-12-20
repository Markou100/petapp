import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/app_theme.dart';
import '../../core/lazy_indexed_stack.dart';
import 'quick_add.dart';
import '../../core/notification_service.dart';
import '../../core/push_service.dart';
import '../reminders/reminders_store.dart';
import 'package:petapp/l10n/app_localizations.dart';
import '../home/home_screen.dart';
import '../offers/offers_screen.dart';
import '../map/map_screen.dart';
import '../profile/profile_screen.dart';

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key});

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> with WidgetsBindingObserver {
  int _currentIndex = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // Ask once, where it makes sense: the person is signed in and about to see reminders.
    NotificationService.requestPermissions();
    // Signed in: tell the server where to reach this phone.
    PushHolder.coordinator?.onSignedIn();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  // Someone else may have marked a shared reminder done while the app was in the background.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed || !mounted) return;
    // Coming back from a permission prompt, the camera or the share menu also counts as
    // "resumed"; once a minute is enough.
    final now = DateTime.now();
    if (_lastResumeReload != null && now.difference(_lastResumeReload!) < const Duration(minutes: 1)) return;
    _lastResumeReload = now;
    context.read<RemindersStore>().load();
  }

  // Each tab is built when first opened and then kept, so switching tabs is instant.
  static final _tabs = <WidgetBuilder>[
    (_) => const HomeScreen(),
    (_) => const MapScreen(),
    (_) => const OffersScreen(),
    (_) => const ProfileScreen(),
  ];

  DateTime? _lastResumeReload;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      body: LazyIndexedStack(index: _currentIndex, builders: _tabs),
      bottomNavigationBar: _BottomBar(
        index: _currentIndex,
        onSelect: (index) => setState(() => _currentIndex = index),
        onAdd: () => showQuickAdd(context, onScan: () => setState(() => _currentIndex = 1)),
        labels: [l10n.navHome, l10n.navMap, l10n.navOffers, l10n.navProfile],
        addLabel: l10n.quickAdd,
      ),
    );
  }
}

/// Four tabs with one round button in the middle: the quickest way to add anything,
/// from any screen, under the thumb.
class _BottomBar extends StatelessWidget {
  final int index;
  final ValueChanged<int> onSelect;
  final VoidCallback onAdd;
  final List<String> labels;
  final String addLabel;

  const _BottomBar({required this.index, required this.onSelect, required this.onAdd, required this.labels, required this.addLabel});

  static const _icons = [
    (Icons.home_outlined, Icons.home),
    (Icons.map_outlined, Icons.map),
    (Icons.local_offer_outlined, Icons.local_offer),
    (Icons.person_outline, Icons.person),
  ];

  @override
  Widget build(BuildContext context) {
    Widget tab(int i) {
      final selected = i == index;
      final colour = selected ? AppColors.green : AppColors.muted;
      return Expanded(
        child: InkResponse(
          onTap: () => onSelect(i),
          child: Semantics(
            selected: selected,
            button: true,
            child: Padding(
              padding: const EdgeInsets.only(top: 10, bottom: 6),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(selected ? _icons[i].$2 : _icons[i].$1, color: colour, size: 26),
                  const SizedBox(height: 3),
                  Text(labels[i], maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11, fontWeight: selected ? FontWeight.w800 : FontWeight.w600, color: colour)),
                ],
              ),
            ),
          ),
        ),
      );
    }

    return DecoratedBox(
      decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: AppColors.line))),
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 64,
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              tab(0),
              tab(1),
              Expanded(
                child: Center(
                  child: Transform.translate(
                    offset: const Offset(0, -14),
                    child: Semantics(
                      label: addLabel,
                      button: true,
                      child: Material(
                        color: AppColors.green,
                        shape: const CircleBorder(side: BorderSide(color: AppColors.ground, width: 4)),
                        elevation: 4,
                        shadowColor: AppColors.green,
                        child: InkWell(
                          customBorder: const CircleBorder(),
                          onTap: onAdd,
                          child: const SizedBox(width: 62, height: 62, child: Icon(Icons.add, color: Colors.white, size: 30)),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
              tab(2),
              tab(3),
            ],
          ),
        ),
      ),
    );
  }
}
