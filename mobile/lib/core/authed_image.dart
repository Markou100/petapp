import 'package:flutter/material.dart';

import 'api_client.dart';

/// Whether [path] is an address on our own server. The session token is attached
/// to nothing else, so a link to another site can never receive it.
bool isOwnServerPath(String path) => path.startsWith('/') && !path.startsWith('//');

/// Shows an image the server only gives to signed-in members of a pet.
/// [path] is the address the server returned, such as `/api/files/<id>`.
///
/// [cacheWidth] is the width in real pixels the picture is shown at. A photo can be
/// 1600 pixels wide; decoding all of it for a small round avatar wastes memory and
/// time, so give the width wherever the picture is shown small.
class AuthedImage extends StatelessWidget {
  final String path;
  final BoxFit fit;
  final Widget placeholder;
  final int? cacheWidth;

  const AuthedImage(this.path, {super.key, this.fit = BoxFit.cover, required this.placeholder, this.cacheWidth});

  Widget _image(String token) {
    return Image(
      image: ResizeImage.resizeIfNeeded(cacheWidth, null, NetworkImage(ApiClient.getImageUrl(path), headers: {'Authorization': 'Bearer $token'})),
      fit: fit,
      // The picture already on screen stays while a new one loads.
      gaplessPlayback: true,
      errorBuilder: (_, __, ___) => placeholder,
      loadingBuilder: (_, child, progress) => progress == null ? child : placeholder,
    );
  }

  @override
  Widget build(BuildContext context) {
    if (!isOwnServerPath(path)) return placeholder;
    // The sign-in is normally already known, so the picture starts loading in the first frame.
    final known = ApiClient.tokenNow;
    if (known != null) return _image(known);
    return FutureBuilder<String?>(
      future: ApiClient.getToken(),
      builder: (context, snapshot) => snapshot.data == null ? placeholder : _image(snapshot.data!),
    );
  }
}

/// The width in real pixels for a picture shown [logicalWidth] wide on this screen.
int imageCacheWidth(BuildContext context, double logicalWidth) => (logicalWidth * MediaQuery.devicePixelRatioOf(context)).round();
