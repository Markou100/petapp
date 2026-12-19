import 'package:flutter/material.dart';
import 'package:fl_chart/fl_chart.dart';

class QualityOfLifeScreen extends StatelessWidget {
  const QualityOfLifeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF5F5F5),
      appBar: AppBar(
        title: const Text('Quality of Life'),
        backgroundColor: Colors.white,
        foregroundColor: Colors.black87,
        elevation: 0,
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _buildOverallScore(),
            const SizedBox(height: 24),
            _buildRadarChart(),
            const SizedBox(height: 24),
            _buildCategories(),
          ],
        ),
      ),
    );
  }

  Widget _buildOverallScore() {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        children: [
          Container(
            width: 80,
            height: 80,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(
                color: const Color(0xFF2D6A4F),
                width: 6,
              ),
            ),
            child: const Center(
              child: Text(
                '8.5',
                style: TextStyle(
                  fontSize: 24,
                  fontWeight: FontWeight.bold,
                  color: Color(0xFF2D6A4F),
                ),
              ),
            ),
          ),
          const SizedBox(width: 20),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Overall Score',
                  style: TextStyle(color: Colors.grey, fontSize: 14),
                ),
                const Text(
                  'Good',
                  style: TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.bold,
                    color: Color(0xFF2D6A4F),
                  ),
                ),
                Text(
                  'Your pet is doing well!',
                  style: TextStyle(color: Colors.grey[600], fontSize: 13),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildRadarChart() {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Assessment Overview',
            style: TextStyle(fontWeight: FontWeight.w600, fontSize: 16),
          ),
          const SizedBox(height: 20),
          SizedBox(
            height: 250,
            child: RadarChart(
              RadarChartData(
                radarShape: RadarShape.polygon,
                radarBorderData: const BorderSide(color: Colors.transparent),
                gridBorderData: BorderSide(color: Colors.grey[300]!, width: 1),
                tickBorderData: const BorderSide(color: Colors.transparent),
                ticksTextStyle: const TextStyle(color: Colors.transparent),
                tickCount: 4,
                titlePositionPercentageOffset: 0.25,
                dataSets: [
                  RadarDataSet(
                    fillColor: const Color(0xFFE07A5F).withOpacity(0.2),
                    borderColor: const Color(0xFFE07A5F),
                    borderWidth: 2,
                    dataEntries: const [
                      RadarEntry(value: 4),
                      RadarEntry(value: 3.5),
                      RadarEntry(value: 4.5),
                      RadarEntry(value: 4),
                      RadarEntry(value: 3.5),
                      RadarEntry(value: 4),
                      RadarEntry(value: 4.5),
                    ],
                  ),
                ],
                getTitle: (index, angle) {
                  const titles = [
                    'Behaviour',
                    'Comfort',
                    'Nutrition',
                    'Hygiene',
                    'Mobility',
                    'Happiness',
                    'Health',
                  ];
                  return RadarChartTitle(
                    text: titles[index],
                    angle: 0,
                  );
                },
                titleTextStyle: const TextStyle(fontSize: 11, color: Colors.grey),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCategories() {
    final categories = [
      {'name': 'Behaviour', 'score': 4.0, 'color': const Color(0xFF2D6A4F)},
      {'name': 'Comfort Level', 'score': 3.5, 'color': const Color(0xFFE07A5F)},
      {'name': 'Nutrition', 'score': 4.5, 'color': const Color(0xFF3D5A80)},
      {'name': 'Hygiene', 'score': 4.0, 'color': const Color(0xFF9C6644)},
      {'name': 'Mobility', 'score': 3.5, 'color': const Color(0xFF6B705C)},
      {'name': 'Happiness', 'score': 4.0, 'color': const Color(0xFFF4A261)},
      {'name': 'Health', 'score': 4.5, 'color': const Color(0xFF2A9D8F)},
    ];

    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Categories',
            style: TextStyle(fontWeight: FontWeight.w600, fontSize: 16),
          ),
          const SizedBox(height: 16),
          ...categories.map((c) => Padding(
                padding: const EdgeInsets.only(bottom: 16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(c['name'] as String),
                        Text(
                          '${c['score']}/5',
                          style: TextStyle(
                            fontWeight: FontWeight.w600,
                            color: c['color'] as Color,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    LinearProgressIndicator(
                      value: (c['score'] as double) / 5,
                      backgroundColor: Colors.grey[200],
                      valueColor: AlwaysStoppedAnimation(c['color'] as Color),
                      minHeight: 6,
                      borderRadius: BorderRadius.circular(3),
                    ),
                  ],
                ),
              )),
        ],
      ),
    );
  }
}
