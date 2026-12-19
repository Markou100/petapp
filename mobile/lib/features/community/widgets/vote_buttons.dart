import 'package:flutter/material.dart';

class VoteButtons extends StatelessWidget {
  final int score;
  final String? userVote;
  final Function(String vote) onVote;
  final bool vertical;

  const VoteButtons({
    super.key,
    required this.score,
    required this.userVote,
    required this.onVote,
    this.vertical = false,
  });

  @override
  Widget build(BuildContext context) {
    final isUpvoted = userVote == 'up';
    final isDownvoted = userVote == 'down';

    if (vertical) {
      return Column(
        children: [
          _buildVoteButton(
            icon: Icons.arrow_upward,
            isActive: isUpvoted,
            activeColor: Colors.orange,
            onTap: () => onVote('up'),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Text(
              _formatScore(score),
              style: TextStyle(
                fontWeight: FontWeight.bold,
                fontSize: 14,
                color: isUpvoted
                    ? Colors.orange
                    : isDownvoted
                        ? Colors.blue
                        : Colors.grey.shade700,
              ),
            ),
          ),
          _buildVoteButton(
            icon: Icons.arrow_downward,
            isActive: isDownvoted,
            activeColor: Colors.blue,
            onTap: () => onVote('down'),
          ),
        ],
      );
    }

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        _buildVoteButton(
          icon: Icons.arrow_upward,
          isActive: isUpvoted,
          activeColor: Colors.orange,
          onTap: () => onVote('up'),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8),
          child: Text(
            _formatScore(score),
            style: TextStyle(
              fontWeight: FontWeight.bold,
              fontSize: 14,
              color: isUpvoted
                  ? Colors.orange
                  : isDownvoted
                      ? Colors.blue
                      : Colors.grey.shade700,
            ),
          ),
        ),
        _buildVoteButton(
          icon: Icons.arrow_downward,
          isActive: isDownvoted,
          activeColor: Colors.blue,
          onTap: () => onVote('down'),
        ),
      ],
    );
  }

  Widget _buildVoteButton({
    required IconData icon,
    required bool isActive,
    required Color activeColor,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(20),
      child: Container(
        padding: const EdgeInsets.all(6),
        decoration: BoxDecoration(
          color: isActive ? activeColor.withValues(alpha: 0.1) : null,
          shape: BoxShape.circle,
        ),
        child: Icon(
          icon,
          size: 18,
          color: isActive ? activeColor : Colors.grey.shade500,
        ),
      ),
    );
  }

  String _formatScore(int score) {
    if (score.abs() >= 1000000) {
      return '${(score / 1000000).toStringAsFixed(1)}M';
    }
    if (score.abs() >= 1000) {
      return '${(score / 1000).toStringAsFixed(1)}K';
    }
    return score.toString();
  }
}
