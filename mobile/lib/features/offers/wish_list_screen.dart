import 'package:flutter/material.dart';
import 'package:petapp/l10n/app_localizations.dart';

import '../../core/api_errors.dart';
import 'offers_api.dart';

/// What an owner wants offers for, for one pet.
class WishListScreen extends StatefulWidget {
  final String petId;
  final String petName;
  final bool isOwner;

  const WishListScreen({super.key, required this.petId, required this.petName, required this.isOwner});

  @override
  State<WishListScreen> createState() => _WishListScreenState();
}

class _WishListScreenState extends State<WishListScreen> {
  final _text = TextEditingController();
  List<WishItem>? _wishes;
  Object? _error;
  String _kind = 'brand';
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final wishes = await OffersApi.wishes(widget.petId);
      if (mounted) setState(() => _wishes = wishes);
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  /// Runs a change and reloads. Returns whether it worked.
  Future<bool> _run(Future<void> Function() action) async {
    if (_busy) return false;
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      await action();
      await _load();
      return true;
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(l10n, e))));
      return false;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _add() async {
    final text = _text.text.trim();
    if (text.isEmpty) return;
    // What was typed is cleared only once it is saved: a failure must not lose it.
    final added = await _run(() => OffersApi.addWish(widget.petId, _kind, text));
    if (added && mounted) _text.clear();
  }

  String _kindName(AppLocalizations l10n, String kind) {
    switch (kind) {
      case 'brand':
        return l10n.wishKindBrand;
      case 'product':
        return l10n.wishKindProduct;
      default:
        return l10n.wishKindType;
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final wishes = _wishes;

    return Scaffold(
      appBar: AppBar(title: Text('${l10n.wishList} · ${widget.petName}')),
      body: wishes == null
          ? Center(child: _error == null ? const CircularProgressIndicator() : Text(errorText(l10n, _error!)))
          : SingleChildScrollView(
              padding: const EdgeInsets.symmetric(vertical: 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Text(l10n.wishExplain(widget.petName))),
                  if (widget.isOwner) ...[
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
                      child: SegmentedButton<String>(
                        segments: [
                          for (final kind in const ['brand', 'product', 'type'])
                            ButtonSegment(value: kind, label: Text(_kindName(l10n, kind))),
                        ],
                        selected: {_kind},
                        onSelectionChanged: (chosen) => setState(() => _kind = chosen.first),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 12, 8, 0),
                      child: Row(children: [
                        Expanded(
                          child: TextField(
                            controller: _text,
                            maxLength: 120,
                            decoration: InputDecoration(hintText: l10n.wishAddHint, counterText: ''),
                            onSubmitted: (_) => _add(),
                          ),
                        ),
                        IconButton(icon: const Icon(Icons.add), onPressed: _busy ? null : _add),
                      ]),
                    ),
                  ],
                  const SizedBox(height: 8),
                  if (wishes.isEmpty) Padding(padding: const EdgeInsets.all(16), child: Text(l10n.wishEmpty)),
                  for (final wish in wishes)
                    ListTile(
                      title: Text(wish.text),
                      subtitle: Text(wish.fromFood ? '${_kindName(l10n, wish.kind)} · ${l10n.wishFromFood}' : _kindName(l10n, wish.kind)),
                      trailing: widget.isOwner
                          ? IconButton(
                              icon: const Icon(Icons.close),
                              onPressed: _busy ? null : () => _run(() => OffersApi.deleteWish(wish.id)),
                            )
                          : null,
                    ),
                ],
              ),
            ),
    );
  }
}
