'use strict';
/* Query for a Million, competitive side: the airport database (docs/game-quiz.md §16), one of the databases an
   attempt can draw. Same entry shape as data/game-comp-db-shop.js: { key, name, setup, schema, types, join }.
   An invented airport: 20 passengers of its frequent-flyer club, 24 flights of six invented airlines (Velora Air,
   Skyvela, Corvanta, Polar Kite, Sunmoth, Tidewing; the flight numbers are invented too) to real cities, and 54
   bookings made in 2024–2025. Every airline and person is invented.
   The data is built for the questions:
     - passengers 11, 18 and 20 never booked; flights 9, 12, 17, 22 and 24 were never booked;
     - delay_minutes is NULL for the flights that have not flown yet (5, 9, 13, 17); seats_left is 0 for the sold-out
       flights (2, 12, 17, 20);
     - amount_paid = seats × fare, except four discounted bookings (18 and 46: 10 % off, 30: 5 %, 43: 15 %);
     - tier (CHECK) 0–3; flight_no is UNIQUE; the delays are whole minutes (no time-of-day columns);
     - no ties on any column a question sorts or cuts by: fare, delay_minutes, booked_on, joined_on, names and flight
       numbers are all different, and so are seats_left apart from the zeros.
   New rows in the questions: passengers and flights from 101, bookings from 1001.
   The hidden dataset the server also grades with is derived from `setup` by tools/comp-hidden/airport.mjs. */
// eslint-disable-next-line no-var, no-use-before-define
var GAME_COMP_DBS = typeof GAME_COMP_DBS !== 'undefined' ? GAME_COMP_DBS : {};
GAME_COMP_DBS.airport = {
  key: 'airport',
  name: { en: 'Airport', es: 'Aeropuerto' },
  setup: `CREATE TABLE passengers (
  passenger_id  NUMBER(4)    PRIMARY KEY,
  name          VARCHAR2(40) NOT NULL,
  country       VARCHAR2(30) NOT NULL,
  joined_on     DATE         NOT NULL,
  tier          NUMBER(1)    NOT NULL CHECK (tier BETWEEN 0 AND 3)
);
CREATE TABLE flights (
  flight_id      NUMBER(4)    PRIMARY KEY,
  flight_no      VARCHAR2(8)  NOT NULL UNIQUE,
  airline        VARCHAR2(20) NOT NULL,
  destination    VARCHAR2(30) NOT NULL,
  gate           VARCHAR2(3)  NOT NULL,
  fare           NUMBER(7,2)  NOT NULL,
  seats_left     NUMBER(3)    NOT NULL,
  delay_minutes  NUMBER(3)
);
CREATE TABLE bookings (
  booking_id    NUMBER(5)   PRIMARY KEY,
  passenger_id  NUMBER(4)   NOT NULL REFERENCES passengers (passenger_id),
  flight_id     NUMBER(4)   NOT NULL REFERENCES flights (flight_id),
  booked_on     DATE        NOT NULL,
  seats         NUMBER(1)   NOT NULL,
  amount_paid   NUMBER(8,2) NOT NULL
);
INSERT INTO passengers VALUES (1, 'Lucía Ferrán', 'Spain', DATE '2023-02-07', 2);
INSERT INTO passengers VALUES (2, 'Marco Bellini', 'Italy', DATE '2023-03-21', 1);
INSERT INTO passengers VALUES (3, 'Aurélie Fontaine', 'France', DATE '2023-04-09', 3);
INSERT INTO passengers VALUES (4, 'Rodrigo Salcedo', 'Mexico', DATE '2023-05-28', 0);
INSERT INTO passengers VALUES (5, 'Katrin Albers', 'Germany', DATE '2023-07-12', 2);
INSERT INTO passengers VALUES (6, 'Duarte Pires', 'Portugal', DATE '2023-08-30', 1);
INSERT INTO passengers VALUES (7, 'Florencia Ibarra', 'Argentina', DATE '2023-10-16', 3);
INSERT INTO passengers VALUES (8, 'Javier Ortuño', 'Spain', DATE '2023-12-01', 0);
INSERT INTO passengers VALUES (9, 'Margaux Blanc', 'France', DATE '2024-01-10', 1);
INSERT INTO passengers VALUES (10, 'Ignacio Fuentes', 'Chile', DATE '2024-02-26', 2);
INSERT INTO passengers VALUES (11, 'Lena Hartmann', 'Germany', DATE '2024-04-11', 0);
INSERT INTO passengers VALUES (12, 'Paloma Cisneros', 'Mexico', DATE '2024-05-29', 1);
INSERT INTO passengers VALUES (13, 'Tiago Moura', 'Portugal', DATE '2024-07-08', 0);
INSERT INTO passengers VALUES (14, 'Carmen Villalba', 'Spain', DATE '2024-08-22', 3);
INSERT INTO passengers VALUES (15, 'Enzo Marchetti', 'Italy', DATE '2024-10-03', 0);
INSERT INTO passengers VALUES (16, 'Valeria Núñez', 'Uruguay', DATE '2024-11-14', 1);
INSERT INTO passengers VALUES (17, 'Théo Garnier', 'France', DATE '2025-01-23', 0);
INSERT INTO passengers VALUES (18, 'Nerea Olabarri', 'Spain', DATE '2025-03-12', 1);
INSERT INTO passengers VALUES (19, 'Itzel Romero', 'Mexico', DATE '2025-04-30', 2);
INSERT INTO passengers VALUES (20, 'Jonas Becker', 'Germany', DATE '2025-06-18', 0);
INSERT INTO flights VALUES (1, 'VLR210', 'Velora Air', 'New York', 'A4', 589.9, 14, 35);
INSERT INTO flights VALUES (2, 'VLR318', 'Velora Air', 'Mexico City', 'A7', 412.5, 0, 22);
INSERT INTO flights VALUES (3, 'VLR425', 'Velora Air', 'Bogotá', 'A2', 276.4, 31, 8);
INSERT INTO flights VALUES (4, 'VLR502', 'Velora Air', 'Lisbon', 'A9', 64.9, 52, 15);
INSERT INTO flights VALUES (5, 'VLR611', 'Velora Air', 'Toronto', 'A5', 498, 3, NULL);
INSERT INTO flights VALUES (6, 'SKV102', 'Skyvela', 'Marrakesh', 'B1', 139.99, 18, 47);
INSERT INTO flights VALUES (7, 'SKV215', 'Skyvela', 'Cairo', 'B6', 345.6, 9, 41);
INSERT INTO flights VALUES (8, 'SKV330', 'Skyvela', 'Athens', 'B3', 158.75, 27, 28);
INSERT INTO flights VALUES (9, 'SKV447', 'Skyvela', 'Reykjavik', 'B8', 219.9, 5, NULL);
INSERT INTO flights VALUES (10, 'CVT120', 'Corvanta', 'Paris', 'C2', 39.99, 80, 12);
INSERT INTO flights VALUES (11, 'CVT134', 'Corvanta', 'Rome', 'C5', 54.5, 46, 30);
INSERT INTO flights VALUES (12, 'CVT156', 'Corvanta', 'Berlin', 'C1', 72.8, 0, 52);
INSERT INTO flights VALUES (13, 'CVT178', 'Corvanta', 'Dublin', 'C7', 47.25, 33, NULL);
INSERT INTO flights VALUES (14, 'PKT901', 'Polar Kite', 'Tokyo', 'D2', 689, 7, 63);
INSERT INTO flights VALUES (15, 'PKT915', 'Polar Kite', 'Oslo', 'D5', 233.4, 22, 55);
INSERT INTO flights VALUES (16, 'PKT927', 'Polar Kite', 'Helsinki', 'D1', 196.2, 2, 19);
INSERT INTO flights VALUES (17, 'PKT940', 'Polar Kite', 'Anchorage', 'D8', 615.75, 0, NULL);
INSERT INTO flights VALUES (18, 'SMT441', 'Sunmoth', 'Tenerife', 'A1', 121.3, 16, 10);
INSERT INTO flights VALUES (19, 'SMT452', 'Sunmoth', 'Malta', 'A6', 168.4, 12, 17);
INSERT INTO flights VALUES (20, 'SMT463', 'Sunmoth', 'Seville', 'A8', 89.95, 0, 5);
INSERT INTO flights VALUES (21, 'TDW705', 'Tidewing', 'Buenos Aires', 'B2', 732.1, 20, 38);
INSERT INTO flights VALUES (22, 'TDW718', 'Tidewing', 'Lima', 'B9', 524.3, 8, 26);
INSERT INTO flights VALUES (23, 'TDW726', 'Tidewing', 'Santiago', 'B4', 701.45, 15, 58);
INSERT INTO flights VALUES (24, 'TDW739', 'Tidewing', 'Montevideo', 'B7', 466.8, 24, 44);
INSERT INTO bookings VALUES (1, 1, 14, DATE '2024-01-09', 1, 689);
INSERT INTO bookings VALUES (2, 2, 1, DATE '2024-01-24', 1, 589.9);
INSERT INTO bookings VALUES (3, 3, 6, DATE '2024-02-08', 1, 139.99);
INSERT INTO bookings VALUES (4, 7, 10, DATE '2024-02-21', 3, 119.97);
INSERT INTO bookings VALUES (5, 4, 3, DATE '2024-03-07', 1, 276.4);
INSERT INTO bookings VALUES (6, 5, 23, DATE '2024-03-20', 1, 701.45);
INSERT INTO bookings VALUES (7, 10, 18, DATE '2024-04-04', 1, 121.3);
INSERT INTO bookings VALUES (8, 6, 8, DATE '2024-04-17', 1, 158.75);
INSERT INTO bookings VALUES (9, 2, 11, DATE '2024-05-02', 2, 109);
INSERT INTO bookings VALUES (10, 9, 10, DATE '2024-05-15', 1, 39.99);
INSERT INTO bookings VALUES (11, 7, 15, DATE '2024-05-30', 1, 233.4);
INSERT INTO bookings VALUES (12, 1, 4, DATE '2024-06-12', 1, 64.9);
INSERT INTO bookings VALUES (13, 13, 21, DATE '2024-06-27', 1, 732.1);
INSERT INTO bookings VALUES (14, 12, 2, DATE '2024-07-01', 1, 412.5);
INSERT INTO bookings VALUES (15, 3, 19, DATE '2024-07-25', 1, 168.4);
INSERT INTO bookings VALUES (16, 8, 10, DATE '2024-08-07', 1, 39.99);
INSERT INTO bookings VALUES (17, 14, 5, DATE '2024-08-22', 1, 498);
INSERT INTO bookings VALUES (18, 15, 1, DATE '2024-09-04', 1, 530.91);
INSERT INTO bookings VALUES (19, 5, 16, DATE '2024-09-19', 1, 196.2);
INSERT INTO bookings VALUES (20, 10, 4, DATE '2024-10-02', 2, 129.8);
INSERT INTO bookings VALUES (21, 16, 16, DATE '2024-10-17', 1, 196.2);
INSERT INTO bookings VALUES (22, 4, 20, DATE '2024-10-30', 1, 89.95);
INSERT INTO bookings VALUES (23, 6, 20, DATE '2024-11-29', 2, 179.9);
INSERT INTO bookings VALUES (24, 7, 13, DATE '2024-12-04', 1, 47.25);
INSERT INTO bookings VALUES (25, 2, 13, DATE '2024-12-18', 1, 47.25);
INSERT INTO bookings VALUES (26, 17, 10, DATE '2025-01-15', 1, 39.99);
INSERT INTO bookings VALUES (27, 1, 15, DATE '2025-01-28', 1, 233.4);
INSERT INTO bookings VALUES (28, 9, 3, DATE '2025-02-12', 1, 276.4);
INSERT INTO bookings VALUES (29, 12, 14, DATE '2025-02-25', 2, 1378);
INSERT INTO bookings VALUES (30, 10, 23, DATE '2025-03-12', 1, 666.38);
INSERT INTO bookings VALUES (31, 7, 10, DATE '2025-03-25', 1, 39.99);
INSERT INTO bookings VALUES (32, 3, 11, DATE '2025-04-09', 1, 54.5);
INSERT INTO bookings VALUES (33, 14, 7, DATE '2025-04-22', 1, 345.6);
INSERT INTO bookings VALUES (34, 19, 6, DATE '2025-05-07', 1, 139.99);
INSERT INTO bookings VALUES (35, 15, 18, DATE '2025-05-20', 1, 121.3);
INSERT INTO bookings VALUES (36, 5, 4, DATE '2025-06-04', 2, 129.8);
INSERT INTO bookings VALUES (37, 13, 1, DATE '2025-06-17', 1, 589.9);
INSERT INTO bookings VALUES (38, 16, 10, DATE '2025-07-02', 3, 119.97);
INSERT INTO bookings VALUES (39, 17, 19, DATE '2025-07-15', 1, 168.4);
INSERT INTO bookings VALUES (40, 6, 7, DATE '2025-07-30', 1, 345.6);
INSERT INTO bookings VALUES (41, 2, 15, DATE '2025-08-12', 3, 700.2);
INSERT INTO bookings VALUES (42, 8, 8, DATE '2025-08-27', 1, 158.75);
INSERT INTO bookings VALUES (43, 10, 21, DATE '2025-09-09', 1, 622.29);
INSERT INTO bookings VALUES (44, 19, 16, DATE '2025-09-24', 1, 196.2);
INSERT INTO bookings VALUES (45, 4, 10, DATE '2025-10-07', 1, 39.99);
INSERT INTO bookings VALUES (46, 7, 21, DATE '2025-10-22', 1, 658.89);
INSERT INTO bookings VALUES (47, 12, 11, DATE '2025-11-04', 1, 54.5);
INSERT INTO bookings VALUES (48, 14, 2, DATE '2025-11-19', 1, 412.5);
INSERT INTO bookings VALUES (49, 15, 3, DATE '2025-12-02', 1, 276.4);
INSERT INTO bookings VALUES (50, 9, 13, DATE '2025-12-09', 1, 47.25);
INSERT INTO bookings VALUES (51, 16, 15, DATE '2025-12-16', 1, 233.4);
INSERT INTO bookings VALUES (52, 17, 10, DATE '2025-12-19', 1, 39.99);
INSERT INTO bookings VALUES (53, 19, 4, DATE '2025-12-22', 2, 129.8);
INSERT INTO bookings VALUES (54, 7, 11, DATE '2025-12-28', 1, 54.5);
`,
  schema: {
    passengers: ['passenger_id', 'name', 'country', 'joined_on', 'tier'],
    flights: ['flight_id', 'flight_no', 'airline', 'destination', 'gate', 'fare', 'seats_left', 'delay_minutes'],
    bookings: ['booking_id', 'passenger_id', 'flight_id', 'booked_on', 'seats', 'amount_paid'],
  },
  types: {
    passengers: ['NUMBER(4)', 'VARCHAR2(40)', 'VARCHAR2(30)', 'DATE', 'NUMBER(1)'],
    flights: ['NUMBER(4)', 'VARCHAR2(8)', 'VARCHAR2(20)', 'VARCHAR2(30)', 'VARCHAR2(3)', 'NUMBER(7,2)', 'NUMBER(3)', 'NUMBER(3)'],
    bookings: ['NUMBER(5)', 'NUMBER(4)', 'NUMBER(4)', 'DATE', 'NUMBER(1)', 'NUMBER(8,2)'],
  },
  join: 'SELECT <columns>\nFROM bookings b\nJOIN flights f ON f.flight_id = b.flight_id;',
};
if (typeof module !== 'undefined') module.exports = GAME_COMP_DBS.airport;
