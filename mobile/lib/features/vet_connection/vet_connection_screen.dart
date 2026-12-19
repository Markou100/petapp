import 'package:flutter/material.dart';
import '../../core/api_client.dart';

class VetConnectionScreen extends StatefulWidget {
  final String petId;

  const VetConnectionScreen({super.key, required this.petId});

  @override
  State<VetConnectionScreen> createState() => _VetConnectionScreenState();
}

class _VetConnectionScreenState extends State<VetConnectionScreen> {
  final _vetIdController = TextEditingController();
  bool _isLoading = false;
  String? _message;

  Future<void> _assignVet() async {
    if (_vetIdController.text.trim().isEmpty) return;

    setState(() {
      _isLoading = true;
      _message = null;
    });

    try {
      await ApiClient.post('/vet/pets/${widget.petId}/vet', {
        'vet_id': _vetIdController.text.trim(),
      });
      setState(() => _message = 'Vet assigned successfully');
      _vetIdController.clear();
    } catch (e) {
      setState(() => _message = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _removeVet() async {
    setState(() {
      _isLoading = true;
      _message = null;
    });

    try {
      await ApiClient.delete('/vet/pets/${widget.petId}/vet');
      setState(() => _message = 'Vet removed');
    } catch (e) {
      setState(() => _message = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Vet Connection')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'Connect your pet with a veterinarian by entering their ID.',
              style: TextStyle(fontSize: 16),
            ),
            const SizedBox(height: 24),
            TextField(
              controller: _vetIdController,
              decoration: const InputDecoration(
                labelText: 'Vet ID',
                hintText: 'Enter the vet\'s user ID',
              ),
            ),
            const SizedBox(height: 16),
            if (_message != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 16),
                child: Text(
                  _message!,
                  style: TextStyle(
                    color: _message!.contains('success') ? Colors.green : Colors.red,
                  ),
                ),
              ),
            FilledButton(
              onPressed: _isLoading ? null : _assignVet,
              child: _isLoading
                  ? const SizedBox(
                      height: 20,
                      width: 20,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Text('Assign Vet'),
            ),
            const SizedBox(height: 16),
            OutlinedButton(
              onPressed: _isLoading ? null : _removeVet,
              child: const Text('Remove Current Vet'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  void dispose() {
    _vetIdController.dispose();
    super.dispose();
  }
}
