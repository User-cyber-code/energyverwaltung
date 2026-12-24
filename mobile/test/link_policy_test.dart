import 'package:flutter_test/flutter_test.dart';
import 'package:lore_energieportal/services/link_policy.dart';

void main() {
  final policy = LinkPolicy(Uri.parse('https://portal.example.de'));

  test('portal pages stay inside the app', () {
    expect(policy.classify(Uri.parse('https://portal.example.de/invite/abc')), LinkTarget.inApp);
  });

  test('mail, phone and foreign websites open outside', () {
    expect(policy.classify(Uri.parse('mailto:service@lore.de')), LinkTarget.external);
    expect(policy.classify(Uri.parse('tel:+49301234')), LinkTarget.external);
    expect(policy.classify(Uri.parse('https://play.google.com/store')), LinkTarget.external);
  });

  test('unknown schemes are blocked', () {
    expect(policy.classify(Uri.parse('javascript:alert(1)')), LinkTarget.blocked);
    expect(policy.classify(Uri.parse('file:///etc/passwd')), LinkTarget.blocked);
  });

  test('invitation links from the e-mail map onto the portal', () {
    expect(
      policy.portalPageFor(Uri.parse('https://portal.example.de/invite/xyz')).toString(),
      'https://portal.example.de/invite/xyz',
    );
    expect(policy.portalPageFor(Uri.parse('https://evil.example/invite/xyz')), isNull);
  });
}
