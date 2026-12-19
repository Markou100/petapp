import 'package:flutter/material.dart';

import '../features/auth/biometric_screen.dart';
import 'biometric_service.dart';

/// Sits above every screen of the app and covers all of them with the unlock
/// screen when the owner has turned the lock on: when the app is opened with a
/// saved sign-in, and when it returns after five minutes or more in the background.
///
/// It lives above the navigator on purpose, so a screen opened on top of the
/// home screen is covered too.
class LockGate extends StatefulWidget {
  final Widget child;

  /// Whether an owner is signed in. `null` while the saved sign-in is still being checked.
  final bool? signedIn;

  final Future<bool> Function() isEnabled;
  final Future<bool> Function() isAvailable;
  final Future<bool> Function(String reason) authenticate;
  final Future<void> Function() onSignOut;
  final DateTime Function() now;

  const LockGate({
    super.key,
    required this.child,
    required this.signedIn,
    required this.isEnabled,
    required this.isAvailable,
    required this.authenticate,
    required this.onSignOut,
    this.now = DateTime.now,
  });

  @override
  State<LockGate> createState() => _LockGateState();
}

class _LockGateState extends State<LockGate> with WidgetsBindingObserver {
  /// Whether opening the app should lock it; null until the phone has answered.
  bool? _lockAtStart;
  bool _startSettled = false;
  bool _locked = false;

  /// True while a return from the background is being checked.
  bool _checkingReturn = false;
  DateTime? _backgroundedAt;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _wantsLock(backgroundedAt: null).then((wanted) {
      if (!mounted) return;
      _lockAtStart = wanted;
      _settleStart();
    });
  }

  @override
  void didUpdateWidget(LockGate oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.signedIn == false && _locked) _locked = false;
    _settleStart();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  Future<bool> _wantsLock({required DateTime? backgroundedAt}) async {
    try {
      final enabled = await widget.isEnabled();
      final available = enabled && await widget.isAvailable();
      return shouldLock(enabled: enabled, available: available, backgroundedAt: backgroundedAt, now: widget.now());
    } catch (_) {
      // If the phone cannot tell us, do not lock the owner out of their own data.
      return false;
    }
  }

  /// Decides the lock for app start once both answers are in: the phone's and the sign-in's.
  void _settleStart() {
    if (_startSettled || _lockAtStart == null || widget.signedIn == null) return;
    setState(() {
      _startSettled = true;
      _locked = _lockAtStart! && widget.signedIn!;
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) {
      _backgroundedAt ??= widget.now();
      return;
    }
    if (state != AppLifecycleState.resumed || _backgroundedAt == null) return;

    final since = _backgroundedAt!;
    _backgroundedAt = null;
    if (_locked || widget.signedIn != true) return;
    if (widget.now().difference(since) < lockAfter) return;

    // Cover the app at once; the phone's answer decides whether it stays covered.
    setState(() => _checkingReturn = true);
    _wantsLock(backgroundedAt: since).then((wanted) {
      if (!mounted) return;
      setState(() {
        _checkingReturn = false;
        _locked = wanted && widget.signedIn == true;
      });
    });
  }

  @override
  Widget build(BuildContext context) {
    final undecided = (!_startSettled && widget.signedIn != false) || _checkingReturn;
    final covered = _locked || undecided;

    return Stack(
      children: [
        // Kept in the tree so the owner returns to the screen they left.
        Offstage(offstage: covered, child: widget.child),
        if (_locked)
          BiometricScreen(
            authenticate: widget.authenticate,
            onSuccess: () => setState(() => _locked = false),
            onSignOut: () async {
              await widget.onSignOut();
              if (mounted) setState(() => _locked = false);
            },
          )
        else if (undecided)
          const Scaffold(body: Center(child: CircularProgressIndicator())),
      ],
    );
  }
}
