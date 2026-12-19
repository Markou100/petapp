import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

class WeightPoint {
  final DateTime date;
  final double kg;

  const WeightPoint(this.date, this.kg);
}

/// Whole calendar days from [from] to [to]. Counted on the dates themselves, so the
/// day the clocks change (23 or 25 hours long) is still one day.
int daysBetween(DateTime from, DateTime to) =>
    DateTime.utc(to.year, to.month, to.day).difference(DateTime.utc(from.year, from.month, from.day)).inDays;

/// Where each measurement sits on the chart: days since the first one across, kilograms up.
/// Sorted by date; measurements on the same day keep the order they were given in.
List<FlSpot> chartSpots(List<WeightPoint> points) {
  if (points.isEmpty) return const [];
  final indexed = [for (var i = 0; i < points.length; i++) (i, points[i])];
  indexed.sort((a, b) {
    final byDay = daysBetween(b.$2.date, a.$2.date);
    return byDay != 0 ? byDay : a.$1.compareTo(b.$1);
  });
  final first = indexed.first.$2.date;
  return [for (final (_, p) in indexed) FlSpot(daysBetween(first, p.date).toDouble(), p.kg)];
}

/// The pet's weight over time. Shows nothing until there are two measurements to join.
class WeightChart extends StatelessWidget {
  final List<WeightPoint> points;

  const WeightChart({super.key, required this.points});

  @override
  Widget build(BuildContext context) {
    if (points.length < 2) return const SizedBox.shrink();

    final spots = chartSpots(points);
    final theme = Theme.of(context);
    final locale = Localizations.localeOf(context).toLanguageTag();
    final dayFormat = DateFormat.MMMd(locale);
    final number = NumberFormat.decimalPattern(locale);

    final first = points.map((p) => p.date).reduce((a, b) => a.isBefore(b) ? a : b);
    final lowest = spots.map((s) => s.y).reduce((a, b) => a < b ? a : b);
    final highest = spots.map((s) => s.y).reduce((a, b) => a > b ? a : b);
    final margin = ((highest - lowest) * 0.2).clamp(0.5, 50.0);
    final span = spots.last.x;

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
                      dayFormat.format(DateTime(first.year, first.month, first.day + value.round())),
                      style: theme.textTheme.labelSmall,
                    ),
                  ),
                ),
              ),
            ),
            lineBarsData: [
              LineChartBarData(
                spots: spots,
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
