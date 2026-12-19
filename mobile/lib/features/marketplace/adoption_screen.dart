import 'package:flutter/material.dart';

class AdoptionScreen extends StatelessWidget {
  const AdoptionScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final pets = [
      {'name': 'Buddy', 'breed': 'Golden Retriever', 'age': '2 years', 'gender': 'Male', 'type': 'dog'},
      {'name': 'Luna', 'breed': 'Persian Cat', 'age': '1 year', 'gender': 'Female', 'type': 'cat'},
      {'name': 'Max', 'breed': 'German Shepherd', 'age': '3 years', 'gender': 'Male', 'type': 'dog'},
      {'name': 'Bella', 'breed': 'Siamese Cat', 'age': '6 months', 'gender': 'Female', 'type': 'cat'},
      {'name': 'Charlie', 'breed': 'Beagle', 'age': '1 year', 'gender': 'Male', 'type': 'dog'},
      {'name': 'Milo', 'breed': 'Tabby Cat', 'age': '2 years', 'gender': 'Male', 'type': 'cat'},
    ];

    return Scaffold(
      backgroundColor: const Color(0xFFF5F5F5),
      appBar: AppBar(
        title: const Text('Adopt a Pet'),
        backgroundColor: Colors.white,
        foregroundColor: Colors.black87,
        elevation: 0,
      ),
      body: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            color: const Color(0xFFE07A5F).withOpacity(0.1),
            child: Row(
              children: [
                const Icon(Icons.favorite, color: Color(0xFFE07A5F)),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Give them a loving home',
                        style: TextStyle(fontWeight: FontWeight.w600),
                      ),
                      Text(
                        'These pets are waiting for you',
                        style: TextStyle(color: Colors.grey[600], fontSize: 13),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                _buildFilterChip('All', true),
                const SizedBox(width: 8),
                _buildFilterChip('Dogs', false),
                const SizedBox(width: 8),
                _buildFilterChip('Cats', false),
              ],
            ),
          ),
          Expanded(
            child: ListView.builder(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              itemCount: pets.length,
              itemBuilder: (context, index) {
                final pet = pets[index];
                return _buildPetCard(context, pet);
              },
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFilterChip(String label, bool isSelected) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      decoration: BoxDecoration(
        color: isSelected ? const Color(0xFFE07A5F) : Colors.white,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: isSelected ? Colors.white : Colors.grey[700],
          fontWeight: isSelected ? FontWeight.w600 : FontWeight.normal,
        ),
      ),
    );
  }

  Widget _buildPetCard(BuildContext context, Map<String, String> pet) {
    final isDog = pet['type'] == 'dog';

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        children: [
          Container(
            width: 120,
            height: 120,
            decoration: BoxDecoration(
              color: isDog
                  ? const Color(0xFFE07A5F).withOpacity(0.1)
                  : const Color(0xFF3D5A80).withOpacity(0.1),
              borderRadius: const BorderRadius.horizontal(left: Radius.circular(16)),
            ),
            child: Icon(
              Icons.pets,
              size: 48,
              color: isDog ? const Color(0xFFE07A5F) : const Color(0xFF3D5A80),
            ),
          ),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          pet['name']!,
                          style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                      Icon(
                        pet['gender'] == 'Male' ? Icons.male : Icons.female,
                        color: pet['gender'] == 'Male' ? Colors.blue : Colors.pink,
                      ),
                    ],
                  ),
                  Text(
                    pet['breed']!,
                    style: TextStyle(color: Colors.grey[600]),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    pet['age']!,
                    style: TextStyle(color: Colors.grey[500], fontSize: 13),
                  ),
                  const SizedBox(height: 8),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: () => _showAdoptDialog(context, pet),
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFFE07A5F),
                        padding: const EdgeInsets.symmetric(vertical: 8),
                      ),
                      child: const Text('Adopt Me'),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  void _showAdoptDialog(BuildContext context, Map<String, String> pet) {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Adopt ${pet['name']}?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('You are about to start the adoption process for ${pet['name']}.'),
            const SizedBox(height: 16),
            const Text('We will contact you within 24 hours to schedule a meet and greet.'),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () {
              Navigator.pop(context);
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(content: Text('Adoption request sent for ${pet['name']}!')),
              );
            },
            style: FilledButton.styleFrom(backgroundColor: const Color(0xFFE07A5F)),
            child: const Text('Submit Request'),
          ),
        ],
      ),
    );
  }
}
