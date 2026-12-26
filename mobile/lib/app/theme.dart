import 'package:flutter/material.dart';

/// Tokens visuales derivados de `src/app/globals.css` y `docs/mobile/README.md`.
class EscuelitasColors {
  const EscuelitasColors._();

  static const Color chalk = Color(0xFFF8FAF5);
  static const Color chalkDeep = Color(0xFFE6EEE2);
  static const Color pitch = Color(0xFF216142);
  static const Color pitchDeep = Color(0xFF184D33);
  static const Color ink = Color(0xFF17251D);
  static const Color inkSoft = Color(0xFF4B5B50);
  static const Color tangerine = Color(0xFFFF6A2B);
  static const Color surface = Color(0xFFFCFEF9);
  static const Color surfaceContainer = Color(0xFFEEF3EA);
  static const Color outline = Color(0xFF78877B);
  static const Color outlineVariant = Color(0xFFD5DFD2);
  static const Color primaryContainer = Color(0xFFD5ECCF);
  static const Color onPrimaryContainer = Color(0xFF183D29);
  static const Color tertiaryContainer = Color(0xFFF8E8CB);
  static const Color onTertiaryContainer = Color(0xFF59401F);
  static const Color dangerContainer = Color(0xFFFCE8E6);
  static const Color onDangerContainer = Color(0xFF7A1D16);
}

class EscuelitasTheme {
  const EscuelitasTheme._();

  static const String displayFont = 'BricolageGrotesque';
  static const String bodyFont = 'Inter';

  static TextStyle display({
    double fontSize = 24,
    FontWeight fontWeight = FontWeight.w800,
    Color color = EscuelitasColors.ink,
    double height = 1.15,
    double letterSpacing = -0.3,
    bool tabularFigures = false,
  }) {
    return TextStyle(
      fontFamily: displayFont,
      fontSize: fontSize,
      fontWeight: fontWeight,
      color: color,
      height: height,
      letterSpacing: letterSpacing,
      fontFeatures:
          tabularFigures
              ? const <FontFeature>[FontFeature.tabularFigures()]
              : null,
    );
  }

  static ThemeData light() {
    const colorScheme = ColorScheme(
      brightness: Brightness.light,
      primary: EscuelitasColors.pitch,
      onPrimary: Colors.white,
      primaryContainer: EscuelitasColors.primaryContainer,
      onPrimaryContainer: EscuelitasColors.onPrimaryContainer,
      secondary: EscuelitasColors.pitchDeep,
      onSecondary: Colors.white,
      secondaryContainer: EscuelitasColors.surfaceContainer,
      onSecondaryContainer: EscuelitasColors.ink,
      tertiary: EscuelitasColors.tangerine,
      onTertiary: Colors.white,
      tertiaryContainer: EscuelitasColors.tertiaryContainer,
      onTertiaryContainer: EscuelitasColors.onTertiaryContainer,
      error: EscuelitasColors.onDangerContainer,
      onError: Colors.white,
      errorContainer: EscuelitasColors.dangerContainer,
      onErrorContainer: EscuelitasColors.onDangerContainer,
      surface: EscuelitasColors.surface,
      onSurface: EscuelitasColors.ink,
      onSurfaceVariant: EscuelitasColors.inkSoft,
      outline: EscuelitasColors.outline,
      outlineVariant: EscuelitasColors.outlineVariant,
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: colorScheme,
      scaffoldBackgroundColor: EscuelitasColors.chalk,
      fontFamily: bodyFont,
      // Inter ya viene espaciada; el tracking de Material la abre de más.
      textTheme: const TextTheme(
        bodyLarge: TextStyle(letterSpacing: 0),
        bodyMedium: TextStyle(letterSpacing: 0),
        bodySmall: TextStyle(letterSpacing: 0),
        titleMedium: TextStyle(letterSpacing: 0),
        titleSmall: TextStyle(letterSpacing: 0),
        labelLarge: TextStyle(letterSpacing: 0),
        labelMedium: TextStyle(letterSpacing: 0),
        labelSmall: TextStyle(letterSpacing: 0),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: EscuelitasColors.surface,
        indicatorColor: EscuelitasColors.primaryContainer,
        height: 68,
        labelTextStyle: WidgetStateProperty.resolveWith(
          (states) => TextStyle(
            fontFamily: bodyFont,
            fontSize: 12,
            fontWeight:
                states.contains(WidgetState.selected)
                    ? FontWeight.w700
                    : FontWeight.w500,
            color:
                states.contains(WidgetState.selected)
                    ? EscuelitasColors.pitch
                    : EscuelitasColors.inkSoft,
          ),
        ),
        iconTheme: WidgetStateProperty.resolveWith(
          (states) => IconThemeData(
            color:
                states.contains(WidgetState.selected)
                    ? EscuelitasColors.pitch
                    : EscuelitasColors.inkSoft,
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: EscuelitasColors.pitch,
          minimumSize: const Size(48, 48),
          textStyle: const TextStyle(
            fontFamily: bodyFont,
            fontSize: 14,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: EscuelitasColors.surface,
        showDragHandle: true,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
        ),
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: EscuelitasColors.chalk,
        foregroundColor: EscuelitasColors.ink,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: TextStyle(
          fontFamily: displayFont,
          fontSize: 20,
          fontWeight: FontWeight.w800,
          color: EscuelitasColors.ink,
          letterSpacing: -0.3,
        ),
      ),
      cardTheme: CardTheme(
        color: EscuelitasColors.surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
          side: const BorderSide(color: EscuelitasColors.outlineVariant),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: EscuelitasColors.surface,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 15,
        ),
        hintStyle: const TextStyle(color: EscuelitasColors.inkSoft),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: EscuelitasColors.outline),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: EscuelitasColors.outline),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(color: EscuelitasColors.pitch, width: 2),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14),
          borderSide: const BorderSide(
            color: EscuelitasColors.onDangerContainer,
            width: 1.5,
          ),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: EscuelitasColors.pitch,
          foregroundColor: Colors.white,
          minimumSize: const Size(48, 50),
          padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 13),
          shape: const StadiumBorder(),
          textStyle: const TextStyle(
            fontFamily: bodyFont,
            fontSize: 15,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: EscuelitasColors.pitch,
          minimumSize: const Size(48, 48),
          side: const BorderSide(color: EscuelitasColors.outline),
          shape: const StadiumBorder(),
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
          textStyle: const TextStyle(
            fontFamily: bodyFont,
            fontSize: 14,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: EscuelitasColors.ink,
        contentTextStyle: const TextStyle(
          fontFamily: bodyFont,
          color: Colors.white,
          fontSize: 14,
          fontWeight: FontWeight.w500,
        ),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
    );
  }
}
