// One-time project setup (Windows, macOS, CI):
//
//   dart run tool/setup.dart --domain portal.example.de
//
// 1. generates the android/ and ios/ folders (flutter create),
// 2. installs packages, app icons and splash screen,
// 3. sets app name, permissions and the invitation app links.
// Safe to run again: every patch checks whether it was already applied.
import 'dart:io';

const appName = 'LORE Energie';
const org = 'de.loreenergy';
const projectName = 'lore_energieportal';

Future<void> main(List<String> args) async {
  final domainIndex = args.indexOf('--domain');
  if (domainIndex < 0 || domainIndex + 1 >= args.length) {
    stderr.writeln('Aufruf: dart run tool/setup.dart --domain <portal-domain ohne https://>');
    exit(64);
  }
  final domain = args[domainIndex + 1];

  if (!Directory('android').existsSync() || !Directory('ios').existsSync()) {
    await run('flutter', ['create', '--org', org, '--project-name', projectName, '--platforms', 'android,ios', '.']);
  }
  await run('flutter', ['pub', 'get']);
  await run('dart', ['run', 'flutter_launcher_icons']);
  await run('dart', ['run', 'flutter_native_splash:create']);

  patchAndroidManifest(domain);
  patchIosInfoPlist();
  writeIosEntitlements(domain);
  stdout.writeln('\nFertig. Android: flutter build appbundle --dart-define=PORTAL_URL=https://$domain');
}

/// Runs a command and stops the setup if it fails.
Future<void> run(String executable, List<String> arguments) async {
  stdout.writeln('> $executable ${arguments.join(' ')}');
  final process = await Process.start(executable, arguments, runInShell: true, mode: ProcessStartMode.inheritStdio);
  final code = await process.exitCode;
  if (code != 0) {
    stderr.writeln('Fehlgeschlagen ($code): $executable ${arguments.join(' ')}');
    exit(code);
  }
}

/// App name, internet permission and the App Link for invitation e-mails.
void patchAndroidManifest(String domain) {
  final file = File('android/app/src/main/AndroidManifest.xml');
  var xml = file.readAsStringSync();
  xml = xml.replaceFirst(RegExp(r'android:label="[^"]*"'), 'android:label="$appName"');
  if (!xml.contains('android.permission.INTERNET')) {
    xml = xml.replaceFirst('<application', '<uses-permission android:name="android.permission.INTERNET"/>\n    <application');
  }
  if (!xml.contains('android:host="$domain"')) {
    const marker = '</activity>';
    final appLink = '''
            <!-- Invitation links open directly in the app (verified via /.well-known/assetlinks.json). -->
            <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW"/>
                <category android:name="android.intent.category.DEFAULT"/>
                <category android:name="android.intent.category.BROWSABLE"/>
                <data android:scheme="https" android:host="$domain" android:pathPrefix="/invite"/>
            </intent-filter>
        ''';
    xml = xml.replaceFirst(marker, '$appLink$marker');
  }
  file.writeAsStringSync(xml);
  stdout.writeln('✓ AndroidManifest.xml');
}

/// Display name and the texts iOS shows when the user uploads a photo of an invoice.
void patchIosInfoPlist() {
  final file = File('ios/Runner/Info.plist');
  var plist = file.readAsStringSync();
  final entries = {
    'CFBundleDisplayName': appName,
    'NSCameraUsageDescription': 'Zum Fotografieren von Energierechnungen und Schreiben für den Upload.',
    'NSPhotoLibraryUsageDescription': 'Zum Hochladen von Energierechnungen und Schreiben aus Ihren Fotos.',
  };
  entries.forEach((key, value) {
    final existing = RegExp('<key>$key</key>\\s*<string>[^<]*</string>');
    final entry = '<key>$key</key>\n\t<string>$value</string>';
    plist = existing.hasMatch(plist)
        ? plist.replaceFirst(existing, entry)
        : plist.replaceFirst('<dict>', '<dict>\n\t$entry');
  });
  file.writeAsStringSync(plist);
  stdout.writeln('✓ Info.plist');
}

/// Universal Links for invitation e-mails (enable "Associated Domains" in Xcode once).
void writeIosEntitlements(String domain) {
  File('ios/Runner/Runner.entitlements').writeAsStringSync('''<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>com.apple.developer.associated-domains</key>
\t<array>
\t\t<string>applinks:$domain</string>
\t</array>
</dict>
</plist>
''');
  stdout.writeln('✓ Runner.entitlements (in Xcode: Runner → Signing & Capabilities → Associated Domains)');
}
