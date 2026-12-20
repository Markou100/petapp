import 'package:petapp/l10n/app_localizations.dart';

import 'api_client.dart';

/// The message to show an owner for a failed request, in their language.
String errorText(AppLocalizations l10n, Object error) {
  if (error is! ApiException) return l10n.errNoConnection;

  switch (error.code) {
    case 'invalid_credentials':
      return l10n.errInvalidCredentials;
    case 'rate_limited':
      return l10n.errRateLimited;
    case 'email_taken':
      return l10n.errEmailTaken;
    case 'terms_required':
      return l10n.errTermsRequired;
    case 'invalid_code':
      return l10n.errInvalidCode;
    case 'code_expired':
      return l10n.errCodeExpired;
    case 'weak_password':
      return l10n.errWeakPassword;
    case 'invalid_token':
      return l10n.errSessionEnded;
    case 'email_unverified':
      return l10n.errEmailUnverified;
    case 'provider_not_configured':
      return l10n.errProviderNotConfigured;
    case 'validation_failed':
      return l10n.errValidation;
    case 'forbidden':
      return l10n.errForbidden;
    case 'not_found':
      return l10n.errNotFound;
    case 'last_owner':
      return l10n.errLastOwner;
    case 'invalid_invitation':
      return l10n.errInvalidInvitation;
    case 'already_member':
      return l10n.errAlreadyMember;
    case 'file_rejected':
      return l10n.errFileRejected;
    case 'file_too_large':
      return l10n.errFileTooLarge;
    case 'too_far':
      return l10n.errTooFar;
    case 'no_position':
      return l10n.errNoPosition;
    case 'already_done':
      return l10n.errAlreadyDone;
    default:
      return l10n.errGeneric(error.statusCode);
  }
}
