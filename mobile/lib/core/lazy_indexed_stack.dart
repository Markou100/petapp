import 'package:flutter/widgets.dart';

/// Tabs that are built the first time they are opened and then kept.
///
/// Going back to a tab shows it at once, exactly as it was left, instead of building
/// it again and asking the server for everything again. A tab nobody opened costs
/// nothing: the map does not start, and no location is asked for, until it is wanted.
class LazyIndexedStack extends StatefulWidget {
  final int index;
  final List<WidgetBuilder> builders;

  const LazyIndexedStack({super.key, required this.index, required this.builders});

  @override
  State<LazyIndexedStack> createState() => _LazyIndexedStackState();
}

class _LazyIndexedStackState extends State<LazyIndexedStack> {
  late final Set<int> _opened = {widget.index};

  @override
  void didUpdateWidget(LazyIndexedStack old) {
    super.didUpdateWidget(old);
    _opened.add(widget.index);
  }

  @override
  Widget build(BuildContext context) {
    return IndexedStack(
      index: widget.index,
      children: [
        for (var i = 0; i < widget.builders.length; i++)
          // Only the tab on show takes part in focus and animations.
          _opened.contains(i) ? TickerMode(enabled: i == widget.index, child: Builder(builder: widget.builders[i])) : const SizedBox.shrink(),
      ],
    );
  }
}
