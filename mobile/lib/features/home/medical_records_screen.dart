import 'package:flutter/material.dart';

class MedicalRecordsScreen extends StatelessWidget {
  const MedicalRecordsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 3,
      child: Scaffold(
        backgroundColor: const Color(0xFFF5F5F5),
        appBar: AppBar(
          title: const Text('Medical Records'),
          backgroundColor: Colors.white,
          foregroundColor: Colors.black87,
          elevation: 0,
          bottom: TabBar(
            labelColor: const Color(0xFF9C6644),
            unselectedLabelColor: Colors.grey,
            indicatorColor: const Color(0xFF9C6644),
            tabs: const [
              Tab(text: 'Vaccinations'),
              Tab(text: 'History'),
              Tab(text: 'Documents'),
            ],
          ),
        ),
        body: TabBarView(
          children: [
            _buildVaccinationsTab(),
            _buildHistoryTab(),
            _buildDocumentsTab(),
          ],
        ),
        floatingActionButton: FloatingActionButton(
          onPressed: () {},
          backgroundColor: const Color(0xFF9C6644),
          child: const Icon(Icons.add),
        ),
      ),
    );
  }

  Widget _buildVaccinationsTab() {
    final vaccinations = [
      {
        'name': 'Rabies',
        'date': 'Jan 15, 2025',
        'nextDue': 'Jan 15, 2026',
        'status': 'current',
      },
      {
        'name': 'DHPP',
        'date': 'Dec 10, 2024',
        'nextDue': 'Dec 10, 2025',
        'status': 'current',
      },
      {
        'name': 'Bordetella',
        'date': 'Nov 5, 2024',
        'nextDue': 'Feb 5, 2025',
        'status': 'due_soon',
      },
      {
        'name': 'Lyme Disease',
        'date': 'Jun 20, 2024',
        'nextDue': 'Jun 20, 2025',
        'status': 'current',
      },
    ];

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: vaccinations.length,
      itemBuilder: (context, index) {
        final v = vaccinations[index];
        final isDueSoon = v['status'] == 'due_soon';

        return Container(
          margin: const EdgeInsets.only(bottom: 12),
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12),
            border: isDueSoon
                ? Border.all(color: Colors.orange[300]!, width: 2)
                : null,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: isDueSoon
                          ? Colors.orange[50]
                          : const Color(0xFF9C6644).withOpacity(0.1),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Icon(
                      Icons.vaccines,
                      color: isDueSoon ? Colors.orange : const Color(0xFF9C6644),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          v['name'] as String,
                          style: const TextStyle(
                            fontWeight: FontWeight.w600,
                            fontSize: 16,
                          ),
                        ),
                        Text(
                          'Last: ${v['date']}',
                          style: TextStyle(
                            color: Colors.grey[600],
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (isDueSoon)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.orange[50],
                        borderRadius: BorderRadius.circular(4),
                      ),
                      child: Text(
                        'Due Soon',
                        style: TextStyle(
                          color: Colors.orange[700],
                          fontSize: 12,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Icon(Icons.event, size: 16, color: Colors.grey[400]),
                  const SizedBox(width: 4),
                  Text(
                    'Next due: ${v['nextDue']}',
                    style: TextStyle(color: Colors.grey[600], fontSize: 13),
                  ),
                ],
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildHistoryTab() {
    final history = [
      {
        'title': 'Annual Check-up',
        'date': 'Jan 15, 2025',
        'doctor': 'Dr. Smith',
        'notes': 'All vitals normal. Weight stable.',
      },
      {
        'title': 'Ear Infection Treatment',
        'date': 'Dec 5, 2024',
        'doctor': 'Dr. Johnson',
        'notes': 'Prescribed ear drops for 7 days.',
      },
      {
        'title': 'Dental Cleaning',
        'date': 'Oct 20, 2024',
        'doctor': 'Dr. Smith',
        'notes': 'Teeth cleaned. Minor tartar buildup removed.',
      },
      {
        'title': 'Skin Allergy',
        'date': 'Aug 12, 2024',
        'doctor': 'Dr. Williams',
        'notes': 'Prescribed antihistamines. Changed diet.',
      },
    ];

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: history.length,
      itemBuilder: (context, index) {
        final h = history[index];

        return Container(
          margin: const EdgeInsets.only(bottom: 12),
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      h['title'] as String,
                      style: const TextStyle(
                        fontWeight: FontWeight.w600,
                        fontSize: 16,
                      ),
                    ),
                  ),
                  Text(
                    h['date'] as String,
                    style: TextStyle(color: Colors.grey[600], fontSize: 13),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Icon(Icons.person, size: 16, color: Colors.grey[400]),
                  const SizedBox(width: 4),
                  Text(
                    h['doctor'] as String,
                    style: TextStyle(color: Colors.grey[600], fontSize: 13),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                h['notes'] as String,
                style: TextStyle(color: Colors.grey[700], fontSize: 14),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildDocumentsTab() {
    final documents = [
      {'name': 'Vaccination Certificate', 'date': 'Jan 15, 2025', 'type': 'pdf'},
      {'name': 'Lab Results - Blood Test', 'date': 'Jan 15, 2025', 'type': 'pdf'},
      {'name': 'X-Ray Image', 'date': 'Dec 5, 2024', 'type': 'image'},
      {'name': 'Pet Insurance Policy', 'date': 'Nov 1, 2024', 'type': 'pdf'},
    ];

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: documents.length,
      itemBuilder: (context, index) {
        final d = documents[index];
        final isPdf = d['type'] == 'pdf';

        return Container(
          margin: const EdgeInsets.only(bottom: 12),
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12),
          ),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: isPdf ? Colors.red[50] : Colors.blue[50],
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(
                  isPdf ? Icons.picture_as_pdf : Icons.image,
                  color: isPdf ? Colors.red : Colors.blue,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      d['name'] as String,
                      style: const TextStyle(fontWeight: FontWeight.w500),
                    ),
                    Text(
                      d['date'] as String,
                      style: TextStyle(color: Colors.grey[600], fontSize: 13),
                    ),
                  ],
                ),
              ),
              IconButton(
                icon: const Icon(Icons.download, color: Colors.grey),
                onPressed: () {},
              ),
            ],
          ),
        );
      },
    );
  }
}
