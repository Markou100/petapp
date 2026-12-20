import 'dart:io';

import 'package:integration_test/integration_test_driver_extended.dart';

// Saves a picture for each step of the walkthrough into the folder named by SCREENSHOT_DIR.
//
// With SIM_DEVICE set (an iPhone simulator's id, or "booted"), the picture is taken of the
// simulator's screen from outside, which also shows system dialogs and the map. Otherwise
// the picture the app took of itself is saved.
Future<void> main() async {
  final folder = Directory(Platform.environment['SCREENSHOT_DIR'] ?? 'build/screenshots');
  final simulator = Platform.environment['SIM_DEVICE'];
  await integrationDriver(onScreenshot: (name, bytes, [args]) async {
    await folder.create(recursive: true);
    final path = '${folder.path}/$name.png';
    if (simulator != null && simulator.isNotEmpty) {
      final result = await Process.run('xcrun', ['simctl', 'io', simulator, 'screenshot', path]);
      return result.exitCode == 0;
    }
    await File(path).writeAsBytes(bytes);
    return true;
  });
}
