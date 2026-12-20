import 'package:flutter/material.dart';

/// The app's colours. One deep green for everything you can press; soft tints to tell
/// kinds of things apart; amber for points and things running out; red only for "lost".
class AppColors {
  static const green = Color(0xFF1F5C45);
  static const greenLight = Color(0xFF2C7A5B);
  static const ink = Color(0xFF15231D);
  static const muted = Color(0xFF5B6B63);
  static const ground = Color(0xFFF4F6F5);
  static const line = Color(0xFFDDE4E0);
  static const amber = Color(0xFFB45F06);
  static const danger = Color(0xFFB3261E);

  static const tintBlue = Color(0xFFE3EEFB);
  static const tintYellow = Color(0xFFFFF3D1);
  static const tintGreen = Color(0xFFDDF3EA);
  static const tintLilac = Color(0xFFECE6FA);
  static const tintPink = Color(0xFFFDE7EE);
  static const tintPeach = Color(0xFFFFE7D6);
  static const tintRed = Color(0xFFFBD9D5);
}

/// One look for the whole app: rounded white cards on a light ground, one typeface with
/// proper Greek letters, large touch targets, and buttons shaped like pills.
ThemeData appTheme() {
  const scheme = ColorScheme(
    brightness: Brightness.light,
    primary: AppColors.green,
    onPrimary: Colors.white,
    primaryContainer: AppColors.tintGreen,
    onPrimaryContainer: AppColors.green,
    secondary: AppColors.amber,
    onSecondary: Colors.white,
    secondaryContainer: AppColors.tintYellow,
    onSecondaryContainer: AppColors.ink,
    tertiary: AppColors.greenLight,
    onTertiary: Colors.white,
    error: AppColors.danger,
    onError: Colors.white,
    errorContainer: AppColors.tintRed,
    onErrorContainer: Color(0xFF8F1D14),
    surface: AppColors.ground,
    onSurface: AppColors.ink,
    onSurfaceVariant: AppColors.muted,
    outline: Color(0xFFC9D4CE),
    outlineVariant: AppColors.line,
    surfaceContainerLowest: Colors.white,
    surfaceContainerLow: Colors.white,
    surfaceContainer: Colors.white,
    surfaceContainerHigh: Colors.white,
    surfaceContainerHighest: Color(0xFFE9EEEB),
  );

  final base = ThemeData(useMaterial3: true, colorScheme: scheme, fontFamily: 'Manrope', scaffoldBackgroundColor: AppColors.ground);
  final text = base.textTheme.apply(bodyColor: AppColors.ink, displayColor: AppColors.ink).copyWith(
        headlineLarge: const TextStyle(fontSize: 30, fontWeight: FontWeight.w800, letterSpacing: -0.5, color: AppColors.ink),
        headlineMedium: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800, letterSpacing: -0.3, color: AppColors.ink),
        headlineSmall: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: AppColors.ink),
        titleLarge: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: AppColors.ink),
        titleMedium: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: AppColors.ink),
        titleSmall: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.ink),
        bodyLarge: const TextStyle(fontSize: 16, fontWeight: FontWeight.w500, color: AppColors.ink),
        bodyMedium: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: AppColors.ink),
        bodySmall: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppColors.muted),
        labelLarge: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
      );

  const pill = StadiumBorder();
  const buttonSize = Size(64, 52);
  const buttonText = TextStyle(fontFamily: 'Manrope', fontSize: 15, fontWeight: FontWeight.w800);

  return base.copyWith(
    textTheme: text,
    appBarTheme: const AppBarTheme(
      backgroundColor: AppColors.ground,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: TextStyle(fontFamily: 'Manrope', fontSize: 20, fontWeight: FontWeight.w800, color: AppColors.ink),
    ),
    cardTheme: CardThemeData(
      color: Colors.white,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
    ),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(minimumSize: buttonSize, shape: pill, textStyle: buttonText)),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(minimumSize: buttonSize, shape: pill, textStyle: buttonText, backgroundColor: AppColors.green, foregroundColor: Colors.white, elevation: 0),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(minimumSize: buttonSize, shape: pill, textStyle: buttonText, side: const BorderSide(color: Color(0xFFC9D4CE), width: 1.5), foregroundColor: AppColors.green),
    ),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(minimumSize: const Size(48, 48), textStyle: buttonText)),
    floatingActionButtonTheme: const FloatingActionButtonThemeData(
      backgroundColor: AppColors.green,
      foregroundColor: Colors.white,
      elevation: 3,
      shape: StadiumBorder(),
      extendedTextStyle: buttonText,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: AppColors.line)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: AppColors.line)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: AppColors.green, width: 2)),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: Colors.white,
      selectedColor: AppColors.green,
      checkmarkColor: Colors.white,
      side: const BorderSide(color: Color(0xFFC9D4CE), width: 1.5),
      shape: pill,
      labelStyle: const TextStyle(fontFamily: 'Manrope', fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.ink),
      secondaryLabelStyle: const TextStyle(fontFamily: 'Manrope', fontSize: 14, fontWeight: FontWeight.w700, color: Colors.white),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
    ),
    listTileTheme: const ListTileThemeData(
      iconColor: AppColors.green,
      titleTextStyle: TextStyle(fontFamily: 'Manrope', fontSize: 16, fontWeight: FontWeight.w700, color: AppColors.ink),
      subtitleTextStyle: TextStyle(fontFamily: 'Manrope', fontSize: 13, fontWeight: FontWeight.w500, color: AppColors.muted),
      minVerticalPadding: 12,
    ),
    dividerTheme: const DividerThemeData(color: AppColors.line, thickness: 1, space: 24),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: AppColors.ink,
      contentTextStyle: const TextStyle(fontFamily: 'Manrope', fontSize: 14, fontWeight: FontWeight.w600, color: Colors.white),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
    ),
    switchTheme: SwitchThemeData(
      thumbColor: WidgetStateProperty.all(Colors.white),
      trackColor: WidgetStateProperty.resolveWith((states) => states.contains(WidgetState.selected) ? AppColors.green : const Color(0xFFC9D4CE)),
      trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
    ),
    segmentedButtonTheme: SegmentedButtonThemeData(
      style: SegmentedButton.styleFrom(
        selectedBackgroundColor: AppColors.green,
        selectedForegroundColor: Colors.white,
        textStyle: const TextStyle(fontFamily: 'Manrope', fontSize: 14, fontWeight: FontWeight.w700),
      ),
    ),
    progressIndicatorTheme: const ProgressIndicatorThemeData(color: AppColors.green),
  );
}
