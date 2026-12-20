'use strict';
/* Query for a Million, competitive side: the Tour de France database (docs/game-quiz.md §16). Every rider and team
   is invented; the places (towns, mountains and climbs where the stages start and finish) are real.
   The 2024 and 2025 editions as seen by a results desk that follows 20 riders of 7 teams: 8 teams, 20 riders,
   24 stages (12 per edition) and 50 stage results (a followed rider's top-20 finish or abandon).
   The data is built for the questions:
     - team 8 has no rider; the 3 riders of team 5 never got a result; riders 8, 13, 14, 18, 19 and 20 have no
       result; rider 1 has 10, rider 2 has 6;
     - stages 9 (Nîmes) and 15 (Rouen) have no result (no followed rider in the top 20) and stage 23 (La Plagne)
       was cancelled: no result; avg_speed (the winner's average speed) is NULL for stages 5, 20, 23 and 24 (not
       recorded);
     - results: position and gap_s are NULL for an abandon (4 rows, 0 points); points follow the position and the
       stage type (Flat 50-30-20-18-16…, Hilly 30-25-22-19-17…, Mountain and Time trial 20-17-15-13-11…; 0 from
       16th down); gap_s is 0 for a winner and also for result 10 (5th in the same time as the winner);
     - no ties on any column a question sorts or cuts by (stage_date, distance_km, avg_speed, joined_on, budget_m,
       names, the points per rider).
   New rows in the questions: teams, riders and stages from 101, results from 1001.
   The hidden dataset the server also grades with is derived from `setup` by tools/comp-hidden/tour.mjs. */
// eslint-disable-next-line no-var, no-use-before-define
var GAME_COMP_DBS = typeof GAME_COMP_DBS !== 'undefined' ? GAME_COMP_DBS : {};
GAME_COMP_DBS.tour = {
  key: 'tour',
  name: { en: 'Tour de France', es: 'Tour de Francia' },
  setup: `CREATE TABLE teams (
  team_id   NUMBER(3)    PRIMARY KEY,
  name      VARCHAR2(40) NOT NULL UNIQUE,
  country   VARCHAR2(30) NOT NULL,
  budget_m  NUMBER(4,1)  NOT NULL
);
CREATE TABLE riders (
  rider_id        NUMBER(3)    PRIMARY KEY,
  name            VARCHAR2(40) NOT NULL,
  country         VARCHAR2(30) NOT NULL,
  team_id         NUMBER(3)    NOT NULL REFERENCES teams (team_id),
  joined_on       DATE         NOT NULL,
  contract_years  NUMBER(1)    NOT NULL CHECK (contract_years BETWEEN 1 AND 4)
);
CREATE TABLE stages (
  stage_id     NUMBER(3)    PRIMARY KEY,
  stage_date   DATE         NOT NULL,
  start_town   VARCHAR2(40) NOT NULL,
  finish_town  VARCHAR2(40) NOT NULL UNIQUE,
  stage_type   VARCHAR2(10) NOT NULL CHECK (stage_type IN ('Flat', 'Hilly', 'Mountain', 'Time trial')),
  distance_km  NUMBER(4,1)  NOT NULL,
  climbs       NUMBER(2)    NOT NULL,
  avg_speed    NUMBER(4,2)
);
CREATE TABLE results (
  result_id  NUMBER(4)  PRIMARY KEY,
  rider_id   NUMBER(3)  NOT NULL REFERENCES riders (rider_id),
  stage_id   NUMBER(3)  NOT NULL REFERENCES stages (stage_id),
  position   NUMBER(3)  CHECK (position >= 1),
  gap_s      NUMBER(4)  CHECK (gap_s >= 0),
  points     NUMBER(2)  NOT NULL,
  UNIQUE (rider_id, stage_id)
);
INSERT INTO teams VALUES (1, 'Azur Velo', 'France', 34.6);
INSERT INTO teams VALUES (2, 'Nordlys Cycling', 'Norway', 22.8);
INSERT INTO teams VALUES (3, 'Meseta Racing', 'Spain', 27.3);
INSERT INTO teams VALUES (4, 'Polder Pro Cycling', 'Netherlands', 31.9);
INSERT INTO teams VALUES (5, 'Alpenglow Cycling', 'Switzerland', 15.4);
INSERT INTO teams VALUES (6, 'Laguna Velo', 'Italy', 19.7);
INSERT INTO teams VALUES (7, 'Bluestone Racing', 'United Kingdom', 25);
INSERT INTO teams VALUES (8, 'Kookaburra Cycling', 'Australia', 12.6);
INSERT INTO riders VALUES (1, 'Lucas Ferrand', 'France', 1, DATE '2021-10-04', 3);
INSERT INTO riders VALUES (2, 'Iker Olabarria', 'Spain', 3, DATE '2022-01-10', 2);
INSERT INTO riders VALUES (3, 'Jens Haugland', 'Norway', 2, DATE '2022-03-21', 4);
INSERT INTO riders VALUES (4, 'Matteo Brivio', 'Italy', 6, DATE '2022-06-13', 1);
INSERT INTO riders VALUES (5, 'Owen Pritchard', 'United Kingdom', 7, DATE '2022-09-05', 2);
INSERT INTO riders VALUES (6, 'Bram Verhoeven', 'Netherlands', 4, DATE '2022-11-28', 3);
INSERT INTO riders VALUES (7, 'Théo Delvaux', 'Belgium', 1, DATE '2023-01-16', 1);
INSERT INTO riders VALUES (8, 'Nico Zehnder', 'Switzerland', 5, DATE '2023-03-06', 2);
INSERT INTO riders VALUES (9, 'Unai Larrabea', 'Spain', 3, DATE '2023-05-22', 4);
INSERT INTO riders VALUES (10, 'Sander Kvist', 'Denmark', 2, DATE '2023-07-10', 1);
INSERT INTO riders VALUES (11, 'Rui Carvalhosa', 'Portugal', 6, DATE '2023-09-18', 2);
INSERT INTO riders VALUES (12, 'Kasper Lindgren', 'Sweden', 2, DATE '2023-12-04', 3);
INSERT INTO riders VALUES (13, 'Tomasz Wierzba', 'Poland', 4, DATE '2024-01-22', 1);
INSERT INTO riders VALUES (14, 'Elia Zanetta', 'Italy', 6, DATE '2024-03-11', 2);
INSERT INTO riders VALUES (15, 'Diego Valdivia', 'Colombia', 3, DATE '2024-05-27', 1);
INSERT INTO riders VALUES (16, 'Maxime Thoury', 'France', 1, DATE '2024-08-19', 4);
INSERT INTO riders VALUES (17, 'Liam Garrity', 'Ireland', 7, DATE '2024-10-07', 2);
INSERT INTO riders VALUES (18, 'Yannick Studer', 'Switzerland', 5, DATE '2025-01-13', 3);
INSERT INTO riders VALUES (19, 'Luca Imboden', 'Switzerland', 5, DATE '2025-03-03', 1);
INSERT INTO riders VALUES (20, 'Arnaud Delcourt', 'France', 4, DATE '2025-06-16', 2);
INSERT INTO stages VALUES (1, DATE '2024-06-29', 'Florence', 'Rimini', 'Hilly', 206, 7, 40.85);
INSERT INTO stages VALUES (2, DATE '2024-07-02', 'Pinerolo', 'Valloire', 'Mountain', 139.6, 4, 37.62);
INSERT INTO stages VALUES (3, DATE '2024-07-05', 'Nuits-Saint-Georges', 'Gevrey-Chambertin', 'Time trial', 25.3, 0, 52.94);
INSERT INTO stages VALUES (4, DATE '2024-07-06', 'Mâcon', 'Dijon', 'Flat', 163.5, 1, 44.71);
INSERT INTO stages VALUES (5, DATE '2024-07-07', 'Troyes', 'Troyes', 'Hilly', 199, 4, NULL);
INSERT INTO stages VALUES (6, DATE '2024-07-09', 'Orléans', 'Saint-Amand-Montrond', 'Flat', 187.3, 0, 46.08);
INSERT INTO stages VALUES (7, DATE '2024-07-13', 'Pau', 'Saint-Lary-Soulan', 'Mountain', 151.9, 4, 38.47);
INSERT INTO stages VALUES (8, DATE '2024-07-14', 'Loudenvielle', 'Plateau de Beille', 'Mountain', 197.7, 6, 36.19);
INSERT INTO stages VALUES (9, DATE '2024-07-16', 'Gruissan', 'Nîmes', 'Flat', 188.6, 1, 45.32);
INSERT INTO stages VALUES (10, DATE '2024-07-18', 'Embrun', 'Superdévoluy', 'Hilly', 179.5, 5, 41.66);
INSERT INTO stages VALUES (11, DATE '2024-07-19', 'Embrun', 'Isola 2000', 'Mountain', 144.6, 3, 35.04);
INSERT INTO stages VALUES (12, DATE '2024-07-21', 'Monaco', 'Nice', 'Time trial', 33.7, 2, 48.87);
INSERT INTO stages VALUES (13, DATE '2025-07-05', 'Lille', 'Lille', 'Flat', 184.9, 1, 43.58);
INSERT INTO stages VALUES (14, DATE '2025-07-06', 'Lauwin-Planque', 'Boulogne-sur-Mer', 'Hilly', 209.1, 6, 42.37);
INSERT INTO stages VALUES (15, DATE '2025-07-08', 'Amiens', 'Rouen', 'Hilly', 174.2, 3, 43.12);
INSERT INTO stages VALUES (16, DATE '2025-07-09', 'Caen', 'Caen', 'Time trial', 33, 0, 50.21);
INSERT INTO stages VALUES (17, DATE '2025-07-11', 'Saint-Malo', 'Mûr-de-Bretagne', 'Hilly', 197.3, 4, 41.29);
INSERT INTO stages VALUES (18, DATE '2025-07-14', 'Ennezat', 'Le Mont-Dore', 'Mountain', 162.5, 8, 39.05);
INSERT INTO stages VALUES (19, DATE '2025-07-17', 'Pau', 'Hautacam', 'Mountain', 180.8, 5, 37.11);
INSERT INTO stages VALUES (20, DATE '2025-07-18', 'Loudenvielle', 'Peyragudes', 'Time trial', 10.9, 1, NULL);
INSERT INTO stages VALUES (21, DATE '2025-07-22', 'Montpellier', 'Mont Ventoux', 'Mountain', 171.5, 4, 36.74);
INSERT INTO stages VALUES (22, DATE '2025-07-24', 'Vif', 'Courchevel', 'Mountain', 171.2, 5, 34.58);
INSERT INTO stages VALUES (23, DATE '2025-07-25', 'Albertville', 'La Plagne', 'Mountain', 129.9, 4, NULL);
INSERT INTO stages VALUES (24, DATE '2025-07-27', 'Mantes-la-Ville', 'Paris', 'Flat', 132.3, 2, NULL);
INSERT INTO results VALUES (1, 11, 1, 3, 4, 22);
INSERT INTO results VALUES (2, 1, 1, 9, 21, 9);
INSERT INTO results VALUES (3, 3, 1, 14, 37, 3);
INSERT INTO results VALUES (4, 1, 2, 2, 8, 17);
INSERT INTO results VALUES (5, 2, 2, 6, 52, 10);
INSERT INTO results VALUES (6, 6, 3, 1, 0, 20);
INSERT INTO results VALUES (7, 1, 3, 4, 31, 13);
INSERT INTO results VALUES (8, 12, 3, 19, 96, 0);
INSERT INTO results VALUES (9, 3, 4, 1, 0, 50);
INSERT INTO results VALUES (10, 4, 4, 5, 0, 16);
INSERT INTO results VALUES (11, 10, 4, 11, 5, 6);
INSERT INTO results VALUES (12, 11, 5, 1, 0, 30);
INSERT INTO results VALUES (13, 5, 5, 8, 41, 11);
INSERT INTO results VALUES (14, 7, 5, NULL, NULL, 0);
INSERT INTO results VALUES (15, 3, 6, 2, 2, 30);
INSERT INTO results VALUES (16, 4, 6, 7, 6, 12);
INSERT INTO results VALUES (17, 10, 6, 15, 18, 2);
INSERT INTO results VALUES (18, 1, 7, 3, 27, 15);
INSERT INTO results VALUES (19, 2, 7, 5, 63, 11);
INSERT INTO results VALUES (20, 9, 7, 11, 158, 5);
INSERT INTO results VALUES (21, 1, 8, 2, 39, 17);
INSERT INTO results VALUES (22, 2, 8, NULL, NULL, 0);
INSERT INTO results VALUES (23, 15, 8, 13, 247, 3);
INSERT INTO results VALUES (24, 5, 10, 4, 12, 19);
INSERT INTO results VALUES (25, 11, 10, 10, 33, 7);
INSERT INTO results VALUES (26, 1, 11, 1, 0, 20);
INSERT INTO results VALUES (27, 9, 11, 7, 104, 9);
INSERT INTO results VALUES (28, 6, 11, 16, 291, 0);
INSERT INTO results VALUES (29, 1, 12, 2, 22, 17);
INSERT INTO results VALUES (30, 6, 12, 3, 35, 15);
INSERT INTO results VALUES (31, 12, 12, 18, 119, 0);
INSERT INTO results VALUES (32, 3, 13, 1, 0, 50);
INSERT INTO results VALUES (33, 4, 13, 4, 3, 18);
INSERT INTO results VALUES (34, 11, 14, 2, 1, 25);
INSERT INTO results VALUES (35, 17, 14, 4, 26, 19);
INSERT INTO results VALUES (36, 6, 16, 2, 9, 17);
INSERT INTO results VALUES (37, 16, 16, 7, 44, 9);
INSERT INTO results VALUES (38, 16, 17, 5, 15, 17);
INSERT INTO results VALUES (39, 3, 17, NULL, NULL, 0);
INSERT INTO results VALUES (40, 9, 18, 4, 47, 13);
INSERT INTO results VALUES (41, 1, 18, 8, 70, 8);
INSERT INTO results VALUES (42, 1, 19, 1, 0, 20);
INSERT INTO results VALUES (43, 2, 19, 9, 133, 7);
INSERT INTO results VALUES (44, 2, 20, 14, 81, 2);
INSERT INTO results VALUES (45, 2, 21, 2, 19, 17);
INSERT INTO results VALUES (46, 16, 21, 20, 342, 0);
INSERT INTO results VALUES (47, 1, 22, 6, 58, 10);
INSERT INTO results VALUES (48, 5, 22, NULL, NULL, 0);
INSERT INTO results VALUES (49, 4, 24, 3, 7, 20);
INSERT INTO results VALUES (50, 7, 24, 10, 11, 7);
`,
  schema: {
    teams: ['team_id', 'name', 'country', 'budget_m'],
    riders: ['rider_id', 'name', 'country', 'team_id', 'joined_on', 'contract_years'],
    stages: ['stage_id', 'stage_date', 'start_town', 'finish_town', 'stage_type', 'distance_km', 'climbs', 'avg_speed'],
    results: ['result_id', 'rider_id', 'stage_id', 'position', 'gap_s', 'points'],
  },
  types: {
    teams: ['NUMBER(3)', 'VARCHAR2(40)', 'VARCHAR2(30)', 'NUMBER(4,1)'],
    riders: ['NUMBER(3)', 'VARCHAR2(40)', 'VARCHAR2(30)', 'NUMBER(3)', 'DATE', 'NUMBER(1)'],
    stages: ['NUMBER(3)', 'DATE', 'VARCHAR2(40)', 'VARCHAR2(40)', 'VARCHAR2(10)', 'NUMBER(4,1)', 'NUMBER(2)', 'NUMBER(4,2)'],
    results: ['NUMBER(4)', 'NUMBER(3)', 'NUMBER(3)', 'NUMBER(3)', 'NUMBER(4)', 'NUMBER(2)'],
  },
  join: 'SELECT <columns>\nFROM results r\nJOIN riders ri ON ri.rider_id = r.rider_id;',
};
if (typeof module !== 'undefined') module.exports = GAME_COMP_DBS.tour;
