import '../pets/pet_model.dart';

enum OccasionKind { birthday, anniversary, places }

/// Something worth a card: a birthday or anniversary with its number of years, or a
/// number of places visited.
class Occasion {
  final OccasionKind kind;
  final int number;

  const Occasion(this.kind, this.number);

  @override
  bool operator ==(Object other) => other is Occasion && other.kind == kind && other.number == number;

  @override
  int get hashCode => Object.hash(kind, number);

  @override
  String toString() => 'Occasion(${kind.name}, $number)';
}

const _placeMilestones = [1, 5, 10, 25];

bool _isLeap(int year) => (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;

/// Years completed today since [date], when today is its yearly day; otherwise null.
/// A date of 29 February has its day on 28 February in years without one. Nothing in
/// the year itself: a pet is not "0 years old today".
int? _yearsToday(DateTime? date, DateTime today) {
  if (date == null) return null;
  final years = today.year - date.year;
  if (years < 1) return null;
  var month = date.month, day = date.day;
  if (month == 2 && day == 29 && !_isLeap(today.year)) day = 28;
  return today.month == month && today.day == day ? years : null;
}

/// Cards are for an owner's own, living pet.
bool _eligible(Pet pet) => pet.isOwner && !pet.hasPassedAway;

/// What today is for this pet: its birthday, the anniversary of joining the family, both or neither.
List<Occasion> occasionsToday(Pet pet, DateTime today) {
  if (!_eligible(pet)) return const [];
  final birthday = _yearsToday(pet.dateOfBirth, today);
  final anniversary = _yearsToday(pet.joinedOn, today);
  return [
    if (birthday != null) Occasion(OccasionKind.birthday, birthday),
    if (anniversary != null) Occasion(OccasionKind.anniversary, anniversary),
  ];
}

/// The highest places milestone reached with [visits] first visits, or null before the first.
int? placesMilestone(int visits) {
  int? reached;
  for (final step in _placeMilestones) {
    if (visits >= step) reached = step;
  }
  return reached;
}

/// Every card on offer for this pet today.
List<Occasion> cardsFor(Pet pet, DateTime today, {required int placesVisited}) {
  if (!_eligible(pet)) return const [];
  final milestone = placesMilestone(placesVisited);
  return [...occasionsToday(pet, today), if (milestone != null) Occasion(OccasionKind.places, milestone)];
}
