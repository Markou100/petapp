-- Seed data for development/testing
-- Passwords are all 'password123' (bcrypt hashed)

-- Users
INSERT INTO users (id, email, password, role, name, clinic_name, contact_info) VALUES
('11111111-1111-1111-1111-111111111111', 'owner@example.com', '$2a$10$rQEY7xKx8PmDQh.VqXCO/.YqKJYBQKDGqQ7qYBCXvhUvqJXE7Vy5G', 'owner', 'John Smith', NULL, NULL),
('22222222-2222-2222-2222-222222222222', 'owner2@example.com', '$2a$10$rQEY7xKx8PmDQh.VqXCO/.YqKJYBQKDGqQ7qYBCXvhUvqJXE7Vy5G', 'owner', 'Jane Doe', NULL, NULL),
('33333333-3333-3333-3333-333333333333', 'vet@example.com', '$2a$10$rQEY7xKx8PmDQh.VqXCO/.YqKJYBQKDGqQ7qYBCXvhUvqJXE7Vy5G', 'vet', 'Dr. Sarah Wilson', 'Pet Care Clinic', 'contact@petcareclinic.com'),
('44444444-4444-4444-4444-444444444444', 'vet2@example.com', '$2a$10$rQEY7xKx8PmDQh.VqXCO/.YqKJYBQKDGqQ7qYBCXvhUvqJXE7Vy5G', 'vet', 'Dr. Michael Brown', 'Animal Hospital', 'info@animalhospital.com');

-- Pets
INSERT INTO pets (id, owner_id, name, species, breed, date_of_birth, weight_kg, notes) VALUES
('aaaaaaa1-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'Max', 'dog', 'Golden Retriever', '2020-03-15', 32.5, 'Friendly and energetic'),
('aaaaaaa2-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'Whiskers', 'cat', 'Persian', '2019-07-22', 4.2, 'Indoor cat, loves sleeping'),
('aaaaaaa3-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '22222222-2222-2222-2222-222222222222', 'Buddy', 'dog', 'Labrador', '2021-01-10', 28.0, 'Very playful'),
('aaaaaaa4-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '22222222-2222-2222-2222-222222222222', 'Luna', 'cat', 'Siamese', '2022-05-18', 3.8, NULL);

-- Vaccinations
INSERT INTO vaccinations (pet_id, vaccine_name, date_administered, next_due_date) VALUES
('aaaaaaa1-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Rabies', '2024-01-15', '2025-01-15'),
('aaaaaaa1-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'DHPP', '2024-01-15', '2025-01-15'),
('aaaaaaa1-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Bordetella', '2024-06-01', '2025-06-01'),
('aaaaaaa2-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Rabies', '2024-02-20', '2025-02-20'),
('aaaaaaa2-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'FVRCP', '2024-02-20', '2025-02-20'),
('aaaaaaa3-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Rabies', '2024-03-10', '2025-03-10'),
('aaaaaaa3-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'DHPP', '2024-03-10', '2025-03-10'),
('aaaaaaa4-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Rabies', '2024-04-05', '2025-04-05');

-- Medical history
INSERT INTO medical_history (pet_id, date, description, created_by) VALUES
('aaaaaaa1-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2024-01-15', 'Annual checkup - all vitals normal', '33333333-3333-3333-3333-333333333333'),
('aaaaaaa1-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2024-06-20', 'Minor ear infection, prescribed antibiotics', '33333333-3333-3333-3333-333333333333'),
('aaaaaaa2-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2024-02-20', 'Annual checkup - healthy weight', '33333333-3333-3333-3333-333333333333'),
('aaaaaaa3-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2024-03-10', 'First visit - general examination', '44444444-4444-4444-4444-444444444444');

-- Vet connections
INSERT INTO vet_connections (pet_id, vet_id) VALUES
('aaaaaaa1-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '33333333-3333-3333-3333-333333333333'),
('aaaaaaa2-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '33333333-3333-3333-3333-333333333333'),
('aaaaaaa3-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '44444444-4444-4444-4444-444444444444');

-- Reminders
INSERT INTO reminders (user_id, pet_id, title, date) VALUES
('11111111-1111-1111-1111-111111111111', 'aaaaaaa1-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Max grooming appointment', '2025-02-15'),
('11111111-1111-1111-1111-111111111111', 'aaaaaaa2-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Buy cat food', '2025-02-10'),
('22222222-2222-2222-2222-222222222222', 'aaaaaaa3-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Buddy dental cleaning', '2025-03-01');

-- Messages
INSERT INTO messages (pet_id, sender_id, content) VALUES
('aaaaaaa1-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'Hi Dr. Wilson, Max has been scratching his ear a lot lately.'),
('aaaaaaa1-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '33333333-3333-3333-3333-333333333333', 'Hello! That could be an ear infection. Can you bring him in tomorrow for a checkup?'),
('aaaaaaa1-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'Yes, I can come at 2pm. Does that work?'),
('aaaaaaa1-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '33333333-3333-3333-3333-333333333333', 'Perfect, see you then!');
