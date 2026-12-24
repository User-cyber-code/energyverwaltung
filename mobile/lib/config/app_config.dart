/// Build-time configuration of the app.
///
/// The portal address is passed when building, so one code base serves
/// test and production:
///   flutter run --dart-define=PORTAL_URL=http://10.0.2.2:3000   (Android emulator → local PC)
///   flutter build appbundle --dart-define=PORTAL_URL=https://portal.example.de
class AppConfig {
  AppConfig._();

  /// The web portal shown inside the app.
  static final Uri portalUrl = Uri.parse(
    const String.fromEnvironment('PORTAL_URL', defaultValue: 'https://portal.lore-energy.de'),
  );

  /// Appended to the browser user agent so the server can recognise the app.
  static const String userAgentSuffix = 'LoreEnergieApp/1.0';

  /// Brand colour (same navy as the web manifest).
  static const int brandColor = 0xFF0D2148;
}
