import 'package:google_sign_in/google_sign_in.dart';
import 'package:sign_in_with_apple/sign_in_with_apple.dart';

import '../../core/api_client.dart';
import 'auth_provider.dart';

enum SocialProvider { google, apple }

/// Gets a sign-in token from Google or Apple. `null` means the owner cancelled.
abstract class IdentityTokenSource {
  Future<String?> googleIdToken();
  Future<String?> appleIdentityToken();
}

/// The real thing, backed by the phone's Google and Apple sign-in.
class PluginIdentityTokenSource implements IdentityTokenSource {
  final GoogleSignIn _google = GoogleSignIn(scopes: ['email']);

  @override
  Future<String?> googleIdToken() async {
    final account = await _google.signIn();
    if (account == null) return null;
    final authentication = await account.authentication;
    return authentication.idToken;
  }

  @override
  Future<String?> appleIdentityToken() async {
    try {
      final credential = await SignInWithApple.getAppleIDCredential(
        scopes: [AppleIDAuthorizationScopes.email],
      );
      return credential.identityToken;
    } on SignInWithAppleAuthorizationException catch (e) {
      if (e.code == AuthorizationErrorCode.canceled) return null;
      rethrow;
    }
  }
}

/// Signs in with Google or Apple. Returns false when the owner cancelled or
/// declined the privacy terms. A new account needs the terms accepted, so the
/// server's "terms required" answer leads to [askTerms] and one more try.
Future<bool> signInWith(
  SocialProvider provider, {
  required IdentityTokenSource source,
  required AuthProvider auth,
  required Future<bool> Function() askTerms,
  String? locale,
}) async {
  final token =
      provider == SocialProvider.google ? await source.googleIdToken() : await source.appleIdentityToken();
  if (token == null) return false;

  Future<void> attempt({required bool acceptedTerms}) => provider == SocialProvider.google
      ? auth.signInWithGoogle(token, acceptedTerms: acceptedTerms, locale: locale)
      : auth.signInWithApple(token, acceptedTerms: acceptedTerms, locale: locale);

  try {
    await attempt(acceptedTerms: false);
  } on ApiException catch (e) {
    if (e.code != 'terms_required') rethrow;
    if (!await askTerms()) return false;
    await attempt(acceptedTerms: true);
  }
  return true;
}
