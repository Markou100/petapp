import 'package:flutter/material.dart';

/// Closes the screen [context] belongs to, but only if it is still the one on top.
///
/// After a request finishes, the owner may already have gone back. The screen can
/// still be "mounted" while it slides away, and a plain pop would then close
/// whatever is underneath instead.
void popIfCurrent<T>(BuildContext context, [T? result]) {
  if (!context.mounted) return;
  final route = ModalRoute.of(context);
  if (route != null && route.isCurrent) Navigator.of(context).pop(result);
}
