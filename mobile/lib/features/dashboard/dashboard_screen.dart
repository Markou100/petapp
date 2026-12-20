import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../core/lazy_indexed_stack.dart';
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
      bottomNavigationBar: NavigationBar(
        selectedIndex: _currentIndex,
        onDestinationSelected: (index) => setState(() => _currentIndex = index),
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.home_outlined),
            selectedIcon: const Icon(Icons.home),
            label: l10n.navHome,
          ),
          NavigationDestination(
            icon: const Icon(Icons.map_outlined),
            selectedIcon: const Icon(Icons.map),
            label: l10n.navMap,
          ),
          NavigationDestination(
            icon: const Icon(Icons.local_offer_outlined),
            selectedIcon: const Icon(Icons.local_offer),
            label: l10n.navOffers,
          ),
          NavigationDestination(
            icon: const Icon(Icons.person_outline),
            selectedIcon: const Icon(Icons.person),
            label: l10n.navProfile,
          ),
        ],
      ),
    );
  }
}
