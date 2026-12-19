import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api';

interface Pet {
  id: string;
  name: string;
  species: string;
  breed: string;
  owner_name: string;
  owner_email: string;
}

export default function Pets() {
  const [pets, setPets] = useState<Pet[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    api.getAssignedPets()
      .then(setPets)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p>Loading...</p>;

  return (
    <div>
      <h2 style={{ marginBottom: 20 }}>Assigned Pets</h2>
      {pets.length === 0 ? (
        <div className="card">
          <p>No pets assigned to you yet.</p>
        </div>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Species</th>
                <th>Breed</th>
                <th>Owner</th>
              </tr>
            </thead>
            <tbody>
              {pets.map((pet) => (
                <tr key={pet.id} className="clickable-row" onClick={() => navigate(`/pets/${pet.id}`)}>
                  <td>{pet.name}</td>
                  <td>{pet.species}</td>
                  <td>{pet.breed || '-'}</td>
                  <td>{pet.owner_name || pet.owner_email}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
