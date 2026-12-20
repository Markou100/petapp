import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:petapp/l10n/app_localizations.dart';

import '../../core/api_errors.dart';
import '../../core/config.dart';
import '../../core/location.dart';
import 'found_posts_api.dart';

/// A post records a place, so the phone is asked afresh, unless a test supplied its own.
Future<Place?> freshPhonePlaceOr(Future<Place?> Function() locate) => identical(locate, phonePlace) ? freshPhonePlace() : locate();

Future<PickedPhoto?> _pickFromPhone() async {
  // Kept small: enough to recognise a pet, and well under the server's limit.
  final picked = await ImagePicker().pickImage(source: ImageSource.camera, maxWidth: 1600, maxHeight: 1600, imageQuality: 85);
  if (picked == null) return null;
  return (bytes: await picked.readAsBytes(), name: picked.name);
}

/// Pets someone found near the phone, and a way to post one.
class FoundPostsScreen extends StatefulWidget {
  final Future<Place?> Function() locate;
  final Future<PickedPhoto?> Function() pickPhoto;

  /// When given, the list is of pets found around this point (where a pet went missing)
  /// instead of around the phone.
  final Place? around;

  const FoundPostsScreen({super.key, this.around, this.locate = phonePlace, this.pickPhoto = _pickFromPhone});

  @override
  State<FoundPostsScreen> createState() => _FoundPostsScreenState();
}

class _FoundPostsScreenState extends State<FoundPostsScreen> {
  List<FoundPost>? _posts;
  bool _noPlace = false;
  Object? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      // A person's own posts need no location: they are shown first, and can be closed from anywhere.
      final mine = await FoundPostsApi.mine();
      if (mounted && _posts == null) setState(() => _posts = mine);
      final here = widget.around ?? await widget.locate();
      final near = here == null ? const <FoundPost>[] : await FoundPostsApi.near(here);
      final ids = near.map((p) => p.id).toSet();
      if (mounted) {
        setState(() {
          _noPlace = here == null;
          _posts = [...near, ...mine.where((p) => !ids.contains(p.id))];
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  Future<void> _run(Future<void> Function() action) async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      await action();
      await _load();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(l10n, e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _post() async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    // A found pet is posted from where the phone is now, asked afresh each time.
    final here = await freshPhonePlaceOr(widget.locate);
    if (here == null) {
      messenger.showSnackBar(SnackBar(content: Text(l10n.foundNeedPlace)));
      return;
    }
    PickedPhoto? photo;
    try {
      photo = await widget.pickPhoto();
    } catch (_) {
      // The camera could not be used (no permission, or no camera).
      messenger.showSnackBar(SnackBar(content: Text(l10n.foundNeedPhoto)));
      return;
    }
    if (!mounted) return;
    if (photo == null) {
      messenger.showSnackBar(SnackBar(content: Text(l10n.foundNeedPhoto)));
      return;
    }
    final description = TextEditingController();
    final contact = TextEditingController();
    final send = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.foundIFound),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(key: const Key('found-description'), controller: description, maxLength: 1000, maxLines: 3, decoration: InputDecoration(labelText: l10n.foundDescription)),
            TextField(key: const Key('found-contact'), controller: contact, maxLength: 200, decoration: InputDecoration(labelText: l10n.foundContactField)),
            Text(l10n.foundPlaceNote, style: Theme.of(context).textTheme.bodySmall),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(l10n.foundPost)),
        ],
      ),
    );
    if (send != true) return;
    final taken = photo;
    await _run(() => FoundPostsApi.create(photo: taken, at: here, description: description.text.trim(), contact: contact.text.trim()));
  }

  Future<void> _report(FoundPost post) async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final controller = TextEditingController();
    final reason = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.placeReport),
        content: TextField(controller: controller, maxLength: 500, maxLines: 3, autofocus: true, decoration: InputDecoration(hintText: l10n.placeReportHint)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: Text(l10n.cancel)),
          FilledButton(onPressed: () => Navigator.pop(context, controller.text.trim()), child: Text(l10n.placeReportSend)),
        ],
      ),
    );
    if (reason == null || reason.isEmpty) return;
    try {
      await FoundPostsApi.report(post.id, reason);
      messenger.showSnackBar(SnackBar(content: Text(l10n.placeReportThanks)));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(l10n, e))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final posts = _posts;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.foundTitle)),
      floatingActionButton: FloatingActionButton.extended(onPressed: _busy ? null : _post, icon: const Icon(Icons.add_a_photo_outlined), label: Text(l10n.foundIFound)),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.only(bottom: 96),
          children: [
            Padding(padding: const EdgeInsets.all(16), child: Text(l10n.foundExplain)),
            if (_noPlace) Padding(padding: const EdgeInsets.all(24), child: Text(l10n.foundNeedPlace, textAlign: TextAlign.center)),
            if (posts == null)
              Padding(
                padding: const EdgeInsets.all(32),
                child: Center(child: _error == null ? const CircularProgressIndicator() : Text(errorText(l10n, _error!))),
              )
            else if (posts.isEmpty && !_noPlace)
              Padding(padding: const EdgeInsets.all(24), child: Text(l10n.foundNone, textAlign: TextAlign.center)),
            for (final post in posts ?? const <FoundPost>[])
              Card(
                margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                clipBehavior: Clip.antiAlias,
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  if (post.photoUrl != null)
                    // Photos of found pets are public; no sign-in is sent with the request.
                    SizedBox(
                      height: 200,
                      child: Image.network('$serverBaseUrl${post.photoUrl!}', fit: BoxFit.cover, errorBuilder: (_, __, ___) => const SizedBox.shrink()),
                    ),
                  Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      if (post.description != null) Text(post.description!, style: Theme.of(context).textTheme.titleMedium),
                      if (post.distanceKm != null) Text(l10n.helpAway(post.distanceKm! < 1 ? '<1' : '${post.distanceKm}')),
                      if (post.contact != null) Text(l10n.foundContact(post.contact!)),
                      if (!post.mine)
                        Align(
                          alignment: Alignment.centerRight,
                          child: TextButton(onPressed: _busy ? null : () => _report(post), child: Text(l10n.placeReport)),
                        ),
                      if (post.mine)
                        Align(
                          alignment: Alignment.centerRight,
                          child: TextButton(onPressed: _busy ? null : () => _run(() => FoundPostsApi.close(post.id)), child: Text(l10n.foundClose)),
                        ),
                    ]),
                  ),
                ]),
              ),
          ],
        ),
      ),
    );
  }
}
