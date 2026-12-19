import 'package:flutter/material.dart';

import 'api_client.dart';

/// Whether [path] is an address on our own server. The session token is attached
/// to nothing else, so a link to another site can never receive it.
bool isOwnServerPath(String path) => path.startsWith('/') && !path.startsWith('//');

/// Shows an image the server only gives to signed-in members of a pet.
/// [path] is the address the server returned, such as `/api/files/<id>`.
class AuthedImage extends StatelessWidget {
  final String path;
  final BoxFit fit;
  final Widget placeholder;

  const AuthedImage(this.path, {super.key, this.fit = BoxFit.cover, required this.placeholder});

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<String?>(
      future: ApiClient.getToken(),
      builder: (context, snapshot) {
        final token = snapshot.data;
        if (token == null || !isOwnServerPath(path)) return placeholder;
        return Image.network(
          ApiClient.getImageUrl(path),
          headers: {'Authorization': 'Bearer $token'},
          fit: fit,
          errorBuilder: (_, __, ___) => placeholder,
          loadingBuilder: (_, child, progress) => progress == null ? child : placeholder,
        );
      },
    );
  }
}
