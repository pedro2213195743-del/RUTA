-- Bidirectional ride ratings. One rating per participant per completed ride.
CREATE TABLE IF NOT EXISTS ride_ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  rater_id UUID NOT NULL REFERENCES users(id),
  ratee_id UUID NOT NULL REFERENCES users(id),
  stars SMALLINT NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment VARCHAR(500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ride_ratings_one_per_user UNIQUE (ride_id, rater_id),
  CONSTRAINT ride_ratings_no_self CHECK (rater_id <> ratee_id)
);
CREATE INDEX IF NOT EXISTS idx_ride_ratings_ratee ON ride_ratings(ratee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ride_ratings_ride ON ride_ratings(ride_id);
