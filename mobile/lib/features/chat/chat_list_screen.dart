import 'package:flutter/material.dart';
import 'vet_chat_screen.dart';

class ChatListScreen extends StatelessWidget {
  const ChatListScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final vets = [
      {
        'id': '1',
        'name': 'Dr. Smith',
        'specialty': 'General Veterinary',
        'lastMessage': 'Let me know if you have any questions',
        'time': '10:30 AM',
        'unread': 2,
        'online': true,
      },
      {
        'id': '2',
        'name': 'Dr. Johnson',
        'specialty': 'Pet Dermatology',
        'lastMessage': 'The results look good!',
        'time': 'Yesterday',
        'unread': 0,
        'online': false,
      },
      {
        'id': '3',
        'name': 'Dr. Williams',
        'specialty': 'Pet Surgery',
        'lastMessage': 'Schedule a follow-up in 2 weeks',
        'time': 'Mon',
        'unread': 0,
        'online': true,
      },
    ];

    return Scaffold(
      backgroundColor: const Color(0xFFF5F5F5),
      appBar: AppBar(
        title: const Text('Messages'),
        backgroundColor: Colors.white,
        foregroundColor: Colors.black87,
        elevation: 0,
        actions: [
          IconButton(
            icon: const Icon(Icons.search),
            onPressed: () {},
          ),
        ],
      ),
      body: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: vets.length,
        itemBuilder: (context, index) {
          final vet = vets[index];
          return _buildChatItem(context, vet);
        },
      ),
      floatingActionButton: FloatingActionButton(
        onPressed: () => _showNewChatDialog(context),
        backgroundColor: const Color(0xFF2D6A4F),
        child: const Icon(Icons.chat),
      ),
    );
  }

  Widget _buildChatItem(BuildContext context, Map<String, dynamic> vet) {
    final hasUnread = (vet['unread'] as int) > 0;
    final isOnline = vet['online'] as bool;

    return GestureDetector(
      onTap: () => Navigator.push(
        context,
        MaterialPageRoute(builder: (_) => VetChatScreen(vet: vet)),
      ),
      child: Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
        ),
        child: Row(
          children: [
            Stack(
              children: [
                CircleAvatar(
                  radius: 28,
                  backgroundColor: const Color(0xFF2D6A4F),
                  child: Text(
                    vet['name'][4], // First letter of name after "Dr. "
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 20,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                if (isOnline)
                  Positioned(
                    right: 0,
                    bottom: 0,
                    child: Container(
                      width: 14,
                      height: 14,
                      decoration: BoxDecoration(
                        color: Colors.green,
                        shape: BoxShape.circle,
                        border: Border.all(color: Colors.white, width: 2),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Text(
                        vet['name'],
                        style: TextStyle(
                          fontWeight: hasUnread ? FontWeight.bold : FontWeight.w600,
                          fontSize: 15,
                        ),
                      ),
                      const Spacer(),
                      Text(
                        vet['time'],
                        style: TextStyle(
                          color: hasUnread ? const Color(0xFF2D6A4F) : Colors.grey,
                          fontSize: 12,
                          fontWeight: hasUnread ? FontWeight.w600 : FontWeight.normal,
                        ),
                      ),
                    ],
                  ),
                  Text(
                    vet['specialty'],
                    style: TextStyle(color: Colors.grey[500], fontSize: 12),
                  ),
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          vet['lastMessage'],
                          style: TextStyle(
                            color: hasUnread ? Colors.black87 : Colors.grey[600],
                            fontWeight: hasUnread ? FontWeight.w500 : FontWeight.normal,
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      if (hasUnread)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                          decoration: BoxDecoration(
                            color: const Color(0xFF2D6A4F),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Text(
                            '${vet['unread']}',
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 12,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _showNewChatDialog(BuildContext context) {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (context) => Container(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Start New Chat',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 16),
            ListTile(
              leading: const CircleAvatar(
                backgroundColor: Color(0xFF2D6A4F),
                child: Icon(Icons.medical_services, color: Colors.white),
              ),
              title: const Text('Find a Vet'),
              subtitle: const Text('Connect with veterinary specialists'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => Navigator.pop(context),
            ),
            ListTile(
              leading: CircleAvatar(
                backgroundColor: Colors.grey[200],
                child: const Icon(Icons.support_agent, color: Colors.grey),
              ),
              title: const Text('Support'),
              subtitle: const Text('Get help with the app'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => Navigator.pop(context),
            ),
          ],
        ),
      ),
    );
  }
}
