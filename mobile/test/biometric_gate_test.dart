import 'package:flutter_test/flutter_test.dart';
import 'package:petapp/core/biometric_service.dart';

void main() {
  final now = DateTime(2026, 12, 19, 12, 0);

  test('locks at cold start when enabled and available', () {
    expect(shouldLock(enabled: true, available: true, backgroundedAt: null, now: now), isTrue);
  });

  test('does not lock when disabled', () {
    expect(shouldLock(enabled: false, available: true, backgroundedAt: null, now: now), isFalse);
  });

  test('does not lock when the phone has no biometrics', () {
    expect(shouldLock(enabled: true, available: false, backgroundedAt: null, now: now), isFalse);
  });

  test('locks after 5 minutes in the background, not after 4', () {
    DateTime ago(int minutes, [int seconds = 0]) => now.subtract(Duration(minutes: minutes, seconds: seconds));
    expect(shouldLock(enabled: true, available: true, backgroundedAt: ago(4, 59), now: now), isFalse);
    expect(shouldLock(enabled: true, available: true, backgroundedAt: ago(5), now: now), isTrue);
    expect(shouldLock(enabled: true, available: true, backgroundedAt: ago(60), now: now), isTrue);
  });

  test('a long time in the background does not lock when disabled', () {
    expect(
      shouldLock(enabled: false, available: true, backgroundedAt: now.subtract(const Duration(hours: 2)), now: now),
      isFalse,
    );
  });
}
