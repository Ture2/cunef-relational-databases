'use strict';
/* Query for a Million, competitive side: the swimming-pool database (docs/game-quiz.md §16.4). Every member, class,
   instructor and brand is invented; the cities are real.
   An invented municipal swimming-pool centre over 2024 and 2025: 20 members, 24 classes and 53 bookings. A booking is
   a pack of weekly sessions of one class (4, 8 or 12 sessions); fee is the price of one session.
   The data is built for the questions:
     - members 6, 15 and 19 never booked; classes 4, 10 and 23 were never booked;
     - rating is NULL for the classes not rated yet (4, 9, 10 and 14); spots_left is 0 for the full classes (10, 11,
       12 and 20);
     - amount_paid = sessions × fee, except bookings 18 and 46, paid with 10% off;
     - the members' swim_level goes from 0 to 3 (CHECK); classes.title is UNIQUE;
     - no ties on any column a question sorts or cuts by (booked_on, joined_on, fee, rating, title, names).
   New rows in the questions: members and classes from 101, bookings from 1001.
   The hidden dataset the server also grades with is derived from `setup` by tools/comp-hidden/pool.mjs. */
// eslint-disable-next-line no-var, no-use-before-define
var GAME_COMP_DBS = typeof GAME_COMP_DBS !== 'undefined' ? GAME_COMP_DBS : {};
GAME_COMP_DBS.pool = {
  key: 'pool',
  name: { en: 'Swimming pool', es: 'Piscina' },
  setup: `CREATE TABLE members (
  member_id   NUMBER(3)    PRIMARY KEY,
  name        VARCHAR2(40) NOT NULL,
  city        VARCHAR2(30) NOT NULL,
  joined_on   DATE         NOT NULL,
  swim_level  NUMBER(1)    NOT NULL CHECK (swim_level BETWEEN 0 AND 3)
);
CREATE TABLE classes (
  class_id    NUMBER(3)    PRIMARY KEY,
  title       VARCHAR2(40) NOT NULL UNIQUE,
  category    VARCHAR2(20) NOT NULL,
  instructor  VARCHAR2(40) NOT NULL,
  fee         NUMBER(5,2)  NOT NULL,
  spots_left  NUMBER(3)    NOT NULL,
  rating      NUMBER(3,1)
);
CREATE TABLE bookings (
  booking_id   NUMBER(4)   PRIMARY KEY,
  member_id    NUMBER(3)   NOT NULL REFERENCES members (member_id),
  class_id     NUMBER(3)   NOT NULL REFERENCES classes (class_id),
  booked_on    DATE        NOT NULL,
  sessions     NUMBER(2)   NOT NULL,
  amount_paid  NUMBER(7,2) NOT NULL
);
INSERT INTO members VALUES (1, 'Adrián Peñalver', 'Valdemoro', DATE '2023-09-11', 1);
INSERT INTO members VALUES (2, 'Beatriz Olmedo', 'Pinto', DATE '2024-03-28', 0);
INSERT INTO members VALUES (3, 'Carla Mendizábal', 'Getafe', DATE '2023-04-14', 3);
INSERT INTO members VALUES (4, 'Darío Quesada', 'Parla', DATE '2025-04-17', 2);
INSERT INTO members VALUES (5, 'Elsa Ribera', 'Madrid', DATE '2023-12-03', 0);
INSERT INTO members VALUES (6, 'Fermín Lasarte', 'Valdemoro', DATE '2024-06-26', 0);
INSERT INTO members VALUES (7, 'Gloria Ancheta', 'Madrid', DATE '2023-02-13', 2);
INSERT INTO members VALUES (8, 'Hugo Valdivia', 'Fuenlabrada', DATE '2024-11-07', 1);
INSERT INTO members VALUES (9, 'Inés Barrachina', 'Pinto', DATE '2023-07-15', 2);
INSERT INTO members VALUES (10, 'Jaime Ortuño', 'Madrid', DATE '2024-08-06', 3);
INSERT INTO members VALUES (11, 'Karen Whitfield', 'Aranjuez', DATE '2024-02-17', 2);
INSERT INTO members VALUES (12, 'Leire Azpiroz', 'Toledo', DATE '2023-03-28', 1);
INSERT INTO members VALUES (13, 'Mauro Bellini', 'Getafe', DATE '2025-01-17', 0);
INSERT INTO members VALUES (14, 'Nora Castañeda', 'Segovia', DATE '2023-10-31', 3);
INSERT INTO members VALUES (15, 'Olivia Garmendia', 'Pinto', DATE '2025-06-13', 0);
INSERT INTO members VALUES (16, 'Pedro Salazar', 'Parla', DATE '2023-06-04', 0);
INSERT INTO members VALUES (17, 'Rocío Tamayo', 'Toledo', DATE '2024-09-15', 0);
INSERT INTO members VALUES (18, 'Samuel Ibáñez', 'Getafe', DATE '2024-01-26', 1);
INSERT INTO members VALUES (19, 'Teresa Llorente', 'Madrid', DATE '2025-03-08', 1);
INSERT INTO members VALUES (20, 'Víctor Anglada', 'Parla', DATE '2024-05-21', 1);
INSERT INTO classes VALUES (1, 'Open Lane Pass', 'Technique', 'Oscar Velez', 3.25, 40, 7.2);
INSERT INTO classes VALUES (2, 'Aquagym Seniors', 'Aquagym', 'Nuria Belmonte', 4.95, 30, 7);
INSERT INTO classes VALUES (3, 'Scuba Discovery', 'Diving', 'Rubén Salcedo', 10.4, 12, 6.8);
INSERT INTO classes VALUES (4, 'Splash Explorers', 'Kids', 'Marcos Ibarra', 7.3, 4, NULL);
INSERT INTO classes VALUES (5, 'Aqua Spinning', 'Aquagym', 'Héctor Lozano', 18.9, 10, 7.9);
INSERT INTO classes VALUES (6, 'Masters Sprint Set', 'Masters', 'Laura Quintana', 14.1, 15, 8.6);
INSERT INTO classes VALUES (7, 'Baby Splash', 'Babies', 'Alicia Romeu', 14.35, 11, 8.7);
INSERT INTO classes VALUES (8, 'Little Dolphins', 'Kids', 'Marcos Ibarra', 9.8, 13, 8.5);
INSERT INTO classes VALUES (9, 'Breathing Basics', 'Technique', 'Irene Castells', 4.6, 22, NULL);
INSERT INTO classes VALUES (10, 'Triathlon Swim', 'Masters', 'Pablo Arrieta', 17.4, 0, NULL);
INSERT INTO classes VALUES (11, 'Aqua Zumba', 'Aquagym', 'Nuria Belmonte', 12.85, 0, 7.4);
INSERT INTO classes VALUES (12, 'Springboard Basics', 'Diving', 'Rubén Salcedo', 7.45, 0, 6.3);
INSERT INTO classes VALUES (13, 'Stroke Correction', 'Technique', 'Oscar Velez', 3.9, 28, 7.8);
INSERT INTO classes VALUES (14, 'Aqua Pilates', 'Aquagym', 'Irene Castells', 15.9, 3, NULL);
INSERT INTO classes VALUES (15, 'Parent and Baby Float', 'Babies', 'Alicia Romeu', 10.75, 16, 8);
INSERT INTO classes VALUES (16, 'Teen Swim Club', 'Kids', 'Alicia Romeu', 6.4, 18, 7.7);
INSERT INTO classes VALUES (17, 'Open Water Prep', 'Masters', 'Pablo Arrieta', 9.25, 2, 7.5);
INSERT INTO classes VALUES (18, 'Lifeguard Course', 'Lifesaving', 'Sergio Navas', 15.2, 14, 7.6);
INSERT INTO classes VALUES (19, 'Deep Water Jogging', 'Aquagym', 'Héctor Lozano', 8.6, 21, 6.7);
INSERT INTO classes VALUES (20, 'Flip Turn Workshop', 'Technique', 'Oscar Velez', 5.8, 0, 8.4);
INSERT INTO classes VALUES (21, 'Freediving Intro', 'Diving', 'Rubén Salcedo', 11.9, 9, 7.1);
INSERT INTO classes VALUES (22, 'Junior Strokes', 'Kids', 'Marcos Ibarra', 11.3, 7, 8.1);
INSERT INTO classes VALUES (23, 'Water Rescue Skills', 'Lifesaving', 'Sergio Navas', 12.6, 6, 6.6);
INSERT INTO classes VALUES (24, 'Masters Endurance', 'Masters', 'Laura Quintana', 22.5, 5, 8.9);
INSERT INTO bookings VALUES (1, 7, 24, DATE '2024-01-18', 4, 90);
INSERT INTO bookings VALUES (2, 12, 5, DATE '2024-02-01', 4, 75.6);
INSERT INTO bookings VALUES (3, 3, 8, DATE '2024-02-24', 4, 39.2);
INSERT INTO bookings VALUES (4, 14, 1, DATE '2024-03-05', 12, 39);
INSERT INTO bookings VALUES (5, 16, 19, DATE '2024-03-15', 4, 34.4);
INSERT INTO bookings VALUES (6, 9, 7, DATE '2024-04-04', 4, 57.4);
INSERT INTO bookings VALUES (7, 11, 3, DATE '2024-04-17', 4, 41.6);
INSERT INTO bookings VALUES (8, 1, 16, DATE '2024-04-28', 4, 25.6);
INSERT INTO bookings VALUES (9, 12, 13, DATE '2024-05-12', 8, 31.2);
INSERT INTO bookings VALUES (10, 18, 22, DATE '2024-05-19', 4, 45.2);
INSERT INTO bookings VALUES (11, 14, 6, DATE '2024-06-09', 4, 56.4);
INSERT INTO bookings VALUES (12, 7, 2, DATE '2024-06-20', 4, 19.8);
INSERT INTO bookings VALUES (13, 2, 18, DATE '2024-07-02', 4, 60.8);
INSERT INTO bookings VALUES (14, 20, 11, DATE '2024-07-18', 4, 51.4);
INSERT INTO bookings VALUES (15, 3, 21, DATE '2024-07-31', 4, 47.6);
INSERT INTO bookings VALUES (16, 5, 1, DATE '2024-08-09', 4, 13);
INSERT INTO bookings VALUES (17, 10, 15, DATE '2024-08-29', 4, 43);
INSERT INTO bookings VALUES (18, 17, 5, DATE '2024-09-21', 4, 68.04);
INSERT INTO bookings VALUES (19, 9, 20, DATE '2024-10-04', 4, 23.2);
INSERT INTO bookings VALUES (20, 11, 2, DATE '2024-10-19', 8, 39.6);
INSERT INTO bookings VALUES (21, 8, 17, DATE '2024-11-13', 4, 37);
INSERT INTO bookings VALUES (22, 16, 14, DATE '2024-11-21', 4, 63.6);
INSERT INTO bookings VALUES (23, 1, 12, DATE '2024-12-07', 4, 29.8);
INSERT INTO bookings VALUES (24, 14, 8, DATE '2024-12-15', 4, 39.2);
INSERT INTO bookings VALUES (25, 12, 9, DATE '2024-12-31', 4, 18.4);
INSERT INTO bookings VALUES (26, 13, 1, DATE '2025-01-26', 4, 13);
INSERT INTO bookings VALUES (27, 7, 6, DATE '2025-02-03', 4, 56.4);
INSERT INTO bookings VALUES (28, 18, 19, DATE '2025-02-18', 4, 34.4);
INSERT INTO bookings VALUES (29, 20, 24, DATE '2025-02-28', 8, 180);
INSERT INTO bookings VALUES (30, 11, 7, DATE '2025-03-06', 4, 57.4);
INSERT INTO bookings VALUES (31, 14, 1, DATE '2025-03-25', 4, 13);
INSERT INTO bookings VALUES (32, 3, 13, DATE '2025-04-05', 4, 15.6);
INSERT INTO bookings VALUES (33, 10, 22, DATE '2025-04-12', 4, 45.2);
INSERT INTO bookings VALUES (34, 4, 8, DATE '2025-04-30', 4, 39.2);
INSERT INTO bookings VALUES (35, 17, 3, DATE '2025-05-14', 4, 41.6);
INSERT INTO bookings VALUES (36, 9, 2, DATE '2025-05-19', 8, 39.6);
INSERT INTO bookings VALUES (37, 2, 5, DATE '2025-06-03', 4, 75.6);
INSERT INTO bookings VALUES (38, 8, 1, DATE '2025-06-10', 12, 39);
INSERT INTO bookings VALUES (39, 13, 21, DATE '2025-06-30', 4, 47.6);
INSERT INTO bookings VALUES (40, 1, 22, DATE '2025-07-09', 4, 45.2);
INSERT INTO bookings VALUES (41, 12, 6, DATE '2025-07-17', 12, 169.2);
INSERT INTO bookings VALUES (42, 5, 16, DATE '2025-08-06', 4, 25.6);
INSERT INTO bookings VALUES (43, 11, 18, DATE '2025-08-18', 4, 60.8);
INSERT INTO bookings VALUES (44, 4, 7, DATE '2025-08-27', 4, 57.4);
INSERT INTO bookings VALUES (45, 16, 1, DATE '2025-09-14', 4, 13);
INSERT INTO bookings VALUES (46, 14, 18, DATE '2025-09-24', 4, 54.72);
INSERT INTO bookings VALUES (47, 20, 13, DATE '2025-10-01', 4, 15.6);
INSERT INTO bookings VALUES (48, 10, 11, DATE '2025-10-18', 4, 51.4);
INSERT INTO bookings VALUES (49, 17, 19, DATE '2025-10-30', 4, 34.4);
INSERT INTO bookings VALUES (50, 18, 9, DATE '2025-11-06', 4, 18.4);
INSERT INTO bookings VALUES (51, 8, 6, DATE '2025-11-20', 4, 56.4);
INSERT INTO bookings VALUES (52, 13, 1, DATE '2025-11-26', 4, 13);
INSERT INTO bookings VALUES (53, 4, 2, DATE '2025-12-15', 8, 39.6);
`,
  schema: {
    members: ['member_id', 'name', 'city', 'joined_on', 'swim_level'],
    classes: ['class_id', 'title', 'category', 'instructor', 'fee', 'spots_left', 'rating'],
    bookings: ['booking_id', 'member_id', 'class_id', 'booked_on', 'sessions', 'amount_paid'],
  },
  types: {
    members: ['NUMBER(3)', 'VARCHAR2(40)', 'VARCHAR2(30)', 'DATE', 'NUMBER(1)'],
    classes: ['NUMBER(3)', 'VARCHAR2(40)', 'VARCHAR2(20)', 'VARCHAR2(40)', 'NUMBER(5,2)', 'NUMBER(3)', 'NUMBER(3,1)'],
    bookings: ['NUMBER(4)', 'NUMBER(3)', 'NUMBER(3)', 'DATE', 'NUMBER(2)', 'NUMBER(7,2)'],
  },
  join: 'SELECT <columns>\nFROM bookings b\nJOIN members m ON m.member_id = b.member_id;',
};
if (typeof module !== 'undefined') module.exports = GAME_COMP_DBS.pool;
