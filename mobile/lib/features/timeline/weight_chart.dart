import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

class WeightPoint {
  final DateTime date;
  final double kg;

  const WeightPoint(this.date, this.kg);
}

/// The pet's weight over time. Shows nothing until there are two measurements to join.
class WeightChart extends StatelessWidget {
  final List<WeightPoint> points;

  const WeightChart({super.key, required this.points});

  @override
  Widget build(BuildContext context) {
    if (points.length < 2) return const SizedBox.shrink();

    final sorted = [...points]..sort((a, b) => a.date.compareTo(b.date));
    final theme = Theme.of(context);
    final locale = Localizations.localeOf(context).toLanguageTag();
    final dayFormat = DateFormat.MMMd(locale);
    final number = NumberFormat.decimalPattern(locale);

    final first = sorted.first.date;
    double x(DateTime date) => date.difference(first).inDays.toDouble();
    final lowest = sorted.map((p) => p.kg).reduce((a, b) => a < b ? a : b);
    final highest = sorted.map((p) => p.kg).reduce((a, b) => a > b ? a : b);
    final margin = ((highest - lowest) * 0.2).clamp(0.5, 50.0);
    final span = x(sorted.last.date);

    return SizedBox(
      height: 180,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(8, 16, 24, 8),
        child: LineChart(
          LineChartData(
            minY: (lowest - margin).clamp(0, double.infinity),
            maxY: highest + margin,
            minX: 0,
            maxX: span == 0 ? 1 : span,
            gridData: const FlGridData(drawVerticalLine: false),
            borderData: FlBorderData(show: false),
            titlesData: FlTitlesData(
              topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
              rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
              leftTitles: AxisTitles(
                sideTitles: SideTitles(
                  showTitles: true,
                  reservedSize: 40,
                  getTitlesWidget: (value, meta) => Text(number.format(value), style: theme.textTheme.labelSmall),
                ),
              ),
              bottomTitles: AxisTitles(
                sideTitles: SideTitles(
                  showTitles: true,
                  interval: span == 0 ? 1 : span,
                  getTitlesWidget: (value, meta) => Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      dayFormat.format(first.add(Duration(days: value.round()))),
                      style: theme.textTheme.labelSmall,
                    ),
                  ),
                ),
              ),
            ),
            lineBarsData: [
              LineChartBarData(
                spots: [for (final p in sorted) FlSpot(x(p.date), p.kg)],
                color: theme.colorScheme.primary,
                barWidth: 3,
                dotData: const FlDotData(show: true),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
