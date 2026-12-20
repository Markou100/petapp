import 'package:flutter_test/flutter_test.dart';
import 'package:petapp/features/pets/pet_model.dart';

void main() {
  final full = {
    'id': 'p1',
    'name': 'Luna',
    'species': 'rabbit',
    'breed': 'Holland Lop',
    'sex': 'female',
    'colour': 'white',
    'neutered': true,
    'date_of_birth': '2023-05-01',
    'weight_kg': '1.80',
    'microchip': '900123456789012',
    'notes': 'Shy',
    'deceased_at': null,
    'photo_url': '/api/files/abc',
    'role': 'carer',
    'members_count': 3,
  };

  test('fromJson reads every field', () {
    final pet = Pet.fromJson(full);
    expect(pet.species, 'rabbit');
    expect(pet.sex, 'female');
    expect(pet.colour, 'white');
    expect(pet.neutered, isTrue);
    expect(pet.dateOfBirth, DateTime(2023, 5, 1));
    expect(pet.weightKg, 1.8);
    expect(pet.microchip, '900123456789012');
    expect(pet.photoUrl, '/api/files/abc');
    expect(pet.role, 'carer');
    expect(pet.membersCount, 3);
    expect(pet.deceasedAt, isNull);
  });

  test('fromJson tolerates the new fields being absent', () {
    final pet = Pet.fromJson({'id': 'p1', 'name': 'Rex', 'species': 'dog'});
    expect(pet.sex, isNull);
    expect(pet.neutered, isNull);
    expect(pet.role, 'owner');
    expect(pet.membersCount, 1);
    expect(pet.isOwner, isTrue);
    expect(pet.hasPassedAway, isFalse);
  });

  test('isOwner and hasPassedAway', () {
    expect(Pet.fromJson(full).isOwner, isFalse);
    expect(Pet.fromJson({...full, 'role': 'owner'}).isOwner, isTrue);
    final gone = Pet.fromJson({...full, 'deceased_at': '2026-11-30'});
    expect(gone.hasPassedAway, isTrue);
    expect(gone.deceasedAt, DateTime(2026, 11, 30));
  });

  test('petRequest sends dates as plain dates and null for cleared optional fields', () {
    final body = petRequest(
      name: ' Luna ',
      species: 'rabbit',
      breed: '',
      sex: null,
      colour: 'white',
      neutered: null,
      dateOfBirth: DateTime(2023, 5, 1),
      weightKg: '',
      microchip: '',
      notes: '',
      deceasedAt: null,
    );
    expect(body, {
      'name': 'Luna',
      'species': 'rabbit',
      'breed': null,
      'sex': null,
      'colour': 'white',
      'neutered': null,
      'date_of_birth': '2023-05-01',
      'microchip': null,
      'notes': null,
      'deceased_at': null,
      'joined_on': null,
    });
  });

  test('petRequest reads a weight typed with a comma', () {
    final body = petRequest(name: 'Rex', species: 'dog', weightKg: '12,5');
    expect(body['weight_kg'], 12.5);
  });

  test('validateMicrochip accepts empty and 15 digits, refuses anything else', () {
    expect(microchipIsValid(''), isTrue);
    expect(microchipIsValid('900123456789012'), isTrue);
    expect(microchipIsValid('90012345678901'), isFalse);
    expect(microchipIsValid('9001234567890123'), isFalse);
    expect(microchipIsValid('90012345678901X'), isFalse);
  });
}
