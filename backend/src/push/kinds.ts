// The kinds of notification the server sends, and how each behaves.
export interface Kind {
  // Whether a person can switch it off.
  switchable: boolean;
  // Whether it waits for the end of the person's quiet hours.
  holdable: boolean;
  // Whether it shows on the phone, or only tells the app to refresh.
  visible: boolean;
  // When it is about a pet: who must still share that pet at the moment it is delivered.
  audience?: 'owner' | 'member';
  // At most this many in any seven days, when set.
  weeklyCap?: number;
}

export const KINDS: Record<string, Kind> = {
  // Someone now shares a pet you own.
  pet_shared: { switchable: true, holdable: true, visible: true, audience: 'owner' },
  // A shared reminder changed elsewhere; the app quietly refreshes.
  reminders_changed: { switchable: false, holdable: false, visible: false, audience: 'member' },
  // An offer matching your wish list.
  offer: { switchable: true, holdable: true, visible: true, weeklyCap: 3 },
  // A pet is missing near you.
  lost_pet_nearby: { switchable: true, holdable: true, visible: true },
  // News about your own missing pet. Never held back.
  own_pet_alert: { switchable: true, holdable: false, visible: true, audience: 'owner' },
};

// A pet someone helped look for is home. A thank-you, sent once.
KINDS.lost_pet_found = { switchable: false, holdable: true, visible: true };

export const SWITCHABLE_KINDS = Object.keys(KINDS).filter((k) => KINDS[k].switchable);
