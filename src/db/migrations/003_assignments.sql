CREATE TABLE assignments (
  id SERIAL PRIMARY KEY,
  group_id INT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  lesson_id INT REFERENCES lessons(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  due_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed')),
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX assignments_group_idx ON assignments(group_id, status, due_at);

CREATE TABLE assignment_submissions (
  id SERIAL PRIMARY KEY,
  assignment_id INT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  answer TEXT NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  grade INT CHECK (grade BETWEEN 0 AND 100),
  feedback TEXT,
  graded_by INT REFERENCES users(id) ON DELETE SET NULL,
  graded_at TIMESTAMPTZ,
  UNIQUE (assignment_id, user_id)
);
CREATE INDEX assignment_submissions_assignment_idx ON assignment_submissions(assignment_id, submitted_at);
