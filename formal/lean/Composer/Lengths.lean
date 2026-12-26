/-!
Writing a length of time as note values, longest first.

Mirrors `lengths` in `src/note-entry.js`, in units of 1/64 note (1/16 beat).
-/

namespace Composer

/-- The values in the `LENGTHS` table, longest first. -/
def noteValues : List Nat := [64, 48, 32, 24, 16, 12, 8, 6, 4, 2, 1]

/-- Take each value in turn as often as it still fits. -/
def fill : List Nat → Nat → List Nat
  | [], _ => []
  | v :: rest, left =>
    List.replicate (left / v) v ++ fill rest (left % v)

/-- With a value of one unit in the table, nothing is left over. -/
theorem fill_sum (values : List Nat) (one : 1 ∈ values) (n : Nat) :
    (fill values n).sum = n := by
  induction values generalizing n with
  | nil => simp at one
  | cons v rest ih =>
    rw [fill, List.sum_append, List.sum_replicate_nat]
    rcases List.mem_cons.mp one with h | h
    · subst h
      have : ∀ values : List Nat, (fill values 0).sum = 0 := by
        intro values
        induction values with
        | nil => rfl
        | cons w ws ih => simp [fill, ih]
      simp [Nat.mod_one, this]
    · rw [ih h]
      exact Nat.div_add_mod' n v

/-- Every piece is a value from the table. -/
theorem fill_mem (values : List Nat) (n : Nat) : ∀ x ∈ fill values n, x ∈ values := by
  induction values generalizing n with
  | nil => simp [fill]
  | cons v rest ih =>
    intro x hx
    rw [fill, List.mem_append] at hx
    rcases hx with hx | hx
    · rw [(List.mem_replicate.mp hx).2]
      exact List.mem_cons_self
    · exact List.mem_cons_of_mem _ (ih _ x hx)

/-- A bar filled this way has exactly the length asked for. -/
theorem lengths_exact (n : Nat) : (fill noteValues n).sum = n :=
  fill_sum _ (by decide) n

end Composer
