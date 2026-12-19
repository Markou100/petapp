import 'package:google_sign_in/google_sign_in.dart';
import 'package:sign_in_with_apple/sign_in_with_apple.dart';

import '../../core/api_client.dart';
import '../../core/config.dart';
import 'auth_provider.dart';

enum SocialProvider { google, apple }

/// Gets a sign-in token from Google or Apple. `null` means the owner cancelled.
abstract class IdentityTokenSource {
  Future<String?> googleIdToken();
  Future<String?> appleIdentityToken();
}

/// The real thing, backed by the phone's Google and Apple sign-in.
class PluginIdentityTokenSource implements IdentityTokenSource {
  final GoogleSignIn _google = GoogleSignIn(
    scopes: ['email'],
    serverClientId: googleServerClientId.isEmpty ? null : googleServerClientId,
  );

  @override
  Future<String?> googleIdToken() async {
    final account = await _google.signIn();
    if (account == null) return null;
    final authentication = await account.authentication;
    return requireIdToken(authentication.idToken);
  }

  @override
  Future<String?> appleIdentityToken() async {
    try {
      final credential = await SignInWithApple.getAppleIDCredential(
        scopes: [AppleIDAuthorizationScopes.email],
      );
      return requireIdToken(credential.identityToken);
    } on SignInWithAppleAuthorizationException catch (e) {
      if (e.code == AuthorizationErrorCode.canceled) return null;
      rethrow;
    }
  }
}

/// The owner chose an account but the phone got no token: the app's Google or
/// Apple setup is incomplete. That is reported, never treated as a cancel.
String requireIdToken(String? token) {
  if (token == null || token.isEmpty) {
    throw const ApiException(503, 'No sign-in token received', code: 'provider_not_configured');
  }
  return token;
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
