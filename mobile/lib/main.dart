import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'config/app_config.dart';
import 'screens/portal_screen.dart';

/// Entry point of the LORE Energieportal app.
void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setSystemUIOverlayStyle(SystemUiOverlayStyle.dark);
  runApp(const LoreApp());
}

/// Root widget: brand theme and the portal screen.
class LoreApp extends StatelessWidget {
  const LoreApp({super.key});

  /// Builds the themed MaterialApp with the portal as its only screen.
  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'LORE Energieportal',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(AppConfig.brandColor)),
        useMaterial3: true,
      ),
      home: const PortalScreen(),
    );
  }
}
