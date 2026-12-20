import 'package:flutter/material.dart';
import 'package:petapp/l10n/app_localizations.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/api_errors.dart';
import '../auth/auth_provider.dart';
import 'pet_model.dart';
import 'sharing_api.dart';

/// Who shares a pet, and the way to invite or remove people. Owners only.
class SharingScreen extends StatefulWidget {
  final Pet pet;

  const SharingScreen({super.key, required this.pet});

  @override
  State<SharingScreen> createState() => _SharingScreenState();
}

class _SharingScreenState extends State<SharingScreen> {
  List<PetMember> _members = [];
  List<PetInvitation> _invitations = [];
  bool _isLoading = true;
  String? _error;

  String get _petId => widget.pet.id;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final (members, invitations) = await (SharingApi.members(_petId), SharingApi.invitations(_petId)).wait;
      if (!mounted) return;
      setState(() {
        _members = members;
        _invitations = invitations;
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = errorText(AppLocalizations.of(context), e));
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  /// Runs a change, then reloads. A refusal is shown and nothing else happens.
  Future<void> _change(Future<void> Function() action) async {
    // One change at a time: a second tap while the first is on its way does nothing.
    if (_changing) return;
    _changing = true;
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    try {
      await action();
      await _load();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(l10n, e))));
    } finally {
      _changing = false;
    }
  }

  bool _changing = false;

  Future<void> _invite() async {
    final l10n = AppLocalizations.of(context);
    final role = await showModalBottomSheet<String>(
      context: context,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.verified_user_outlined),
              title: Text(l10n.inviteAsOwner),
              onTap: () => Navigator.pop(context, 'owner'),
            ),
            ListTile(
              leading: const Icon(Icons.volunteer_activism_outlined),
              title: Text(l10n.inviteAsCarer),
              onTap: () => Navigator.pop(context, 'carer'),
            ),
          ],
        ),
      ),
    );
    if (role == null) return;

    await _change(() async {
      final invitation = await SharingApi.invite(_petId, role);
      if (mounted && invitation.code != null) await _showCode(invitation.code!);
    });
  }

  Future<void> _showCode(String code) {
    final l10n = AppLocalizations.of(context);
    return showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.inviteCodeTitle),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            SelectableText(
              code,
              style: Theme.of(context).textTheme.headlineSmall?.copyWith(letterSpacing: 2, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 16),
            Text(l10n.inviteCodeHint),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () =>
                SharePlus.instance.share(ShareParams(text: l10n.inviteShareText(widget.pet.name, code))),
            child: Text(l10n.shareCode),
          ),
          FilledButton(onPressed: () => Navigator.pop(context), child: Text(l10n.done)),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final myId = context.read<AuthProvider?>()?.user?['id'];

    return Scaffold(
      appBar: AppBar(title: Text(l10n.sharing)),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _invite,
        icon: const Icon(Icons.person_add_alt),
        label: Text(l10n.invite),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator())
          : _error != null && _members.isEmpty
              ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_error!)))
              : ListView(
                  padding: const EdgeInsets.only(bottom: 96),
                  children: [
                    for (final member in _members)
                      ListTile(
                        leading: CircleAvatar(child: Text(member.displayName.characters.first.toUpperCase())),
                        title: Text(member.userId == myId ? '${member.displayName} (${l10n.you})' : member.displayName),
                        subtitle: Text(roleName(l10n, member.role)),
                        trailing: PopupMenuButton<String>(
                          icon: const Icon(Icons.more_vert),
                          onSelected: (choice) => _change(() => choice == 'remove'
                              ? SharingApi.removeMember(_petId, member.userId)
                              : SharingApi.setRole(_petId, member.userId, choice)),
                          itemBuilder: (_) => [
                            if (member.role == 'carer') PopupMenuItem(value: 'owner', child: Text(l10n.makeOwner)),
                            if (member.role == 'owner') PopupMenuItem(value: 'carer', child: Text(l10n.makeCarer)),
                            PopupMenuItem(value: 'remove', child: Text(l10n.removeMember)),
                          ],
                        ),
                      ),
                    if (_invitations.isNotEmpty) ...[
                      const Divider(),
                      ListTile(dense: true, title: Text(l10n.openInvitations)),
                      for (final invitation in _invitations)
                        ListTile(
                          leading: const Icon(Icons.mail_outline),
                          title: Text(roleName(l10n, invitation.role)),
                          trailing: TextButton(
                            onPressed: () => _change(() => SharingApi.revoke(_petId, invitation.id)),
                            child: Text(l10n.revoke),
                          ),
                        ),
                    ],
                  ],
                ),
    );
  }
}
