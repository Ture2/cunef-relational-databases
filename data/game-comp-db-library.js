'use strict';
/* Query for a Million, competitive side: the public library database (docs/game-quiz.md §16), one of the databases
   an attempt can draw. Same entry shape as data/game-comp-db-shop.js: { key, name, setup, schema, types, join }.
   An invented public library network: 20 members, 24 books and 53 loans in 2024–2025. Every member, book title and
   author is invented; the cities are real.
   The data is built for the questions:
     - members 13, 18 and 20 never borrowed; books 9, 17 and 22 were never lent;
     - rating is NULL for the books not rated yet (5, 9, 13 and 17); copies is 0 for books 2, 12, 17 and 20;
     - return_date is NULL for the 6 loans not returned yet (37, a lost book, and 48, 50, 51, 52, 53);
     - fine is 0 for a loan returned on time or still out, a late fee for a late return, and the book's price for
       the lost book (loan 37); renewals goes from 0 to 3 (CHECK); tier from 0 to 3 (CHECK); books.title is UNIQUE;
     - every loan is after its member's joined_on, and every return after its loan;
     - no ties on any column a question sorts or cuts by: price, rating among the rated books, joined_on, loan_date,
       return_date, the non-zero fines and the names are all different.
   New rows in the questions: members and books from 101, loans from 1001.
   The hidden dataset the server also grades with is derived from `setup` by tools/comp-hidden/library.mjs. */
// eslint-disable-next-line no-var, no-use-before-define
var GAME_COMP_DBS = typeof GAME_COMP_DBS !== 'undefined' ? GAME_COMP_DBS : {};
GAME_COMP_DBS.library = {
  key: 'library',
  name: { en: 'Public library', es: 'Biblioteca' },
  setup: `CREATE TABLE members (
  member_id  NUMBER(4)    PRIMARY KEY,
  name       VARCHAR2(40) NOT NULL,
  city       VARCHAR2(30) NOT NULL,
  joined_on  DATE         NOT NULL,
  tier       NUMBER(1)    NOT NULL CHECK (tier BETWEEN 0 AND 3)
);
CREATE TABLE books (
  book_id  NUMBER(4)    PRIMARY KEY,
  title    VARCHAR2(60) NOT NULL UNIQUE,
  author   VARCHAR2(40) NOT NULL,
  genre    VARCHAR2(20) NOT NULL,
  price    NUMBER(6,2)  NOT NULL,
  copies   NUMBER(3)    NOT NULL,
  rating   NUMBER(3,1)
);
CREATE TABLE loans (
  loan_id      NUMBER(5)   PRIMARY KEY,
  member_id    NUMBER(4)   NOT NULL REFERENCES members (member_id),
  book_id      NUMBER(4)   NOT NULL REFERENCES books (book_id),
  loan_date    DATE        NOT NULL,
  return_date  DATE,
  renewals     NUMBER(1)   NOT NULL CHECK (renewals BETWEEN 0 AND 3),
  fine         NUMBER(6,2) NOT NULL
);
INSERT INTO members VALUES (1, 'Irene Valdés', 'Madrid', DATE '2023-01-16', 2);
INSERT INTO members VALUES (2, 'Marco Bellini', 'Valencia', DATE '2023-02-27', 1);
INSERT INTO members VALUES (3, 'Adela Ruiz', 'Seville', DATE '2023-04-11', 3);
INSERT INTO members VALUES (4, 'Tomás Ortega', 'Bilbao', DATE '2023-05-30', 0);
INSERT INTO members VALUES (5, 'Greta Lindholm', 'Madrid', DATE '2023-07-08', 2);
INSERT INTO members VALUES (6, 'Joaquim Serra', 'Valencia', DATE '2023-08-21', 1);
INSERT INTO members VALUES (7, 'Nuria Castillo', 'Toledo', DATE '2023-10-03', 3);
INSERT INTO members VALUES (8, 'Héctor Lozano', 'Seville', DATE '2023-11-19', 0);
INSERT INTO members VALUES (9, 'Paula Medina', 'Granada', DATE '2024-01-09', 1);
INSERT INTO members VALUES (10, 'Rubén Iglesias', 'Bilbao', DATE '2024-02-20', 2);
INSERT INTO members VALUES (11, 'Clara Montes', 'Zaragoza', DATE '2024-04-02', 0);
INSERT INTO members VALUES (12, 'Sergio Navarro', 'Madrid', DATE '2024-05-14', 1);
INSERT INTO members VALUES (13, 'Olivia Prats', 'Valencia', DATE '2024-06-28', 0);
INSERT INTO members VALUES (14, 'Daniela Fuster', 'Seville', DATE '2024-08-05', 3);
INSERT INTO members VALUES (15, 'Bruno Echeverría', 'Bilbao', DATE '2024-09-17', 0);
INSERT INTO members VALUES (16, 'Marta Sola', 'Toledo', DATE '2024-11-06', 1);
INSERT INTO members VALUES (17, 'Iker Zubiri', 'Oviedo', DATE '2025-01-21', 0);
INSERT INTO members VALUES (18, 'Elena Robles', 'Granada', DATE '2025-03-04', 0);
INSERT INTO members VALUES (19, 'Alma Quintana', 'Madrid', DATE '2025-04-23', 2);
INSERT INTO members VALUES (20, 'Kai Bergström', 'Burgos', DATE '2025-06-12', 1);
INSERT INTO books VALUES (1, 'The Lantern Murders', 'Ana Ibarra', 'Crime', 24.9, 14, 8.1);
INSERT INTO books VALUES (2, 'Silence at Pier Nine', 'Oskar Wendt', 'Crime', 19.5, 0, 7.6);
INSERT INTO books VALUES (3, 'A Ledger of Lies', 'Ana Ibarra', 'Crime', 14.8, 31, 6.9);
INSERT INTO books VALUES (4, 'The Glass Alibi', 'Ruth Calder', 'Crime', 9.6, 52, 7.2);
INSERT INTO books VALUES (5, 'Cold Harbour Road', 'Oskar Wendt', 'Crime', 22.4, 3, NULL);
INSERT INTO books VALUES (6, 'The Ember Throne', 'Lise Marchetti', 'Fantasy', 21.7, 18, 8.7);
INSERT INTO books VALUES (7, 'Wardens of the Mist', 'Tobias Grell', 'Fantasy', 18.3, 9, 8.3);
INSERT INTO books VALUES (8, 'The Copper Wyrm', 'Lise Marchetti', 'Fantasy', 12.6, 27, 7.9);
INSERT INTO books VALUES (9, 'Songs of the Hollow Moon', 'Tobias Grell', 'Fantasy', 16.9, 5, NULL);
INSERT INTO books VALUES (10, 'Salt and Silence', 'Mira Okafor', 'Poetry', 7.4, 80, 7.4);
INSERT INTO books VALUES (11, 'Small Hours', 'Jonas Elm', 'Poetry', 8.8, 46, 8.0);
INSERT INTO books VALUES (12, 'Letters to the Tide', 'Mira Okafor', 'Poetry', 10.2, 0, 8.6);
INSERT INTO books VALUES (13, 'The Orchard Psalms', 'Jonas Elm', 'Poetry', 9.1, 33, NULL);
INSERT INTO books VALUES (14, 'Empires of Dust', 'Clara Westbrook', 'History', 42.5, 7, 9.1);
INSERT INTO books VALUES (15, 'The Last Caravel', 'Rafael Soto', 'History', 31.2, 22, 8.8);
INSERT INTO books VALUES (16, 'Iron Roads of Europe', 'Clara Westbrook', 'History', 27.3, 2, 7.7);
INSERT INTO books VALUES (17, 'The Forgotten Mint', 'Rafael Soto', 'History', 35.6, 0, NULL);
INSERT INTO books VALUES (18, 'Atoms for Beginners', 'Helen Brightwater', 'Science', 26.5, 16, 7.0);
INSERT INTO books VALUES (19, 'The Restless Planet', 'Yusuf Demir', 'Science', 29.9, 12, 7.3);
INSERT INTO books VALUES (20, 'Light Years Away', 'Helen Brightwater', 'Science', 17.8, 0, 6.5);
INSERT INTO books VALUES (21, 'A Summer in Lisbon', 'Inés Navarro', 'Romance', 13.4, 20, 7.8);
INSERT INTO books VALUES (22, 'Paper Hearts', 'Camille Roux', 'Romance', 11.3, 8, 6.8);
INSERT INTO books VALUES (23, 'Roads to Samarkand', 'Peter Hallgren', 'Travel', 33.8, 15, 8.9);
INSERT INTO books VALUES (24, 'Islands of the North', 'Freya Lund', 'Travel', 28.7, 24, 8.2);
INSERT INTO loans VALUES (1, 1, 14, DATE '2024-01-15', DATE '2024-02-02', 0, 0);
INSERT INTO loans VALUES (2, 2, 1, DATE '2024-02-03', DATE '2024-03-08', 1, 1.2);
INSERT INTO loans VALUES (3, 3, 6, DATE '2024-02-20', DATE '2024-03-05', 0, 0);
INSERT INTO loans VALUES (4, 7, 10, DATE '2024-03-04', DATE '2024-04-22', 2, 2.1);
INSERT INTO loans VALUES (5, 4, 3, DATE '2024-03-18', DATE '2024-04-01', 0, 0);
INSERT INTO loans VALUES (6, 5, 23, DATE '2024-04-02', DATE '2024-05-20', 1, 6.3);
INSERT INTO loans VALUES (7, 10, 18, DATE '2024-04-12', DATE '2024-05-02', 0, 0);
INSERT INTO loans VALUES (8, 6, 8, DATE '2024-04-29', DATE '2024-05-27', 1, 0);
INSERT INTO loans VALUES (9, 2, 11, DATE '2024-05-10', DATE '2024-06-30', 2, 3.4);
INSERT INTO loans VALUES (10, 9, 7, DATE '2024-05-23', DATE '2024-06-10', 0, 0);
INSERT INTO loans VALUES (11, 7, 15, DATE '2024-06-06', DATE '2024-07-15', 1, 4.7);
INSERT INTO loans VALUES (12, 1, 4, DATE '2024-06-19', DATE '2024-07-01', 0, 0);
INSERT INTO loans VALUES (13, 11, 21, DATE '2024-07-01', DATE '2024-07-29', 1, 2.4);
INSERT INTO loans VALUES (14, 12, 2, DATE '2024-07-14', DATE '2024-09-02', 2, 0.9);
INSERT INTO loans VALUES (15, 3, 19, DATE '2024-07-30', DATE '2024-08-19', 0, 0);
INSERT INTO loans VALUES (16, 8, 10, DATE '2024-08-11', DATE '2024-09-27', 1, 8.2);
INSERT INTO loans VALUES (17, 14, 24, DATE '2024-08-25', DATE '2024-09-12', 0, 0);
INSERT INTO loans VALUES (18, 15, 1, DATE '2024-09-20', DATE '2024-11-25', 3, 5.6);
INSERT INTO loans VALUES (19, 5, 12, DATE '2024-10-03', DATE '2024-10-24', 0, 0);
INSERT INTO loans VALUES (20, 10, 4, DATE '2024-10-17', DATE '2024-12-02', 2, 1.5);
INSERT INTO loans VALUES (21, 16, 16, DATE '2024-11-08', DATE '2024-12-20', 1, 2.8);
INSERT INTO loans VALUES (22, 4, 5, DATE '2024-11-22', DATE '2024-12-30', 1, 0.6);
INSERT INTO loans VALUES (23, 6, 20, DATE '2024-12-05', DATE '2024-12-23', 0, 0);
INSERT INTO loans VALUES (24, 7, 6, DATE '2024-12-19', DATE '2025-01-27', 1, 3.9);
INSERT INTO loans VALUES (25, 2, 13, DATE '2024-12-28', DATE '2025-01-20', 0, 0);
INSERT INTO loans VALUES (26, 17, 10, DATE '2025-01-25', DATE '2025-02-14', 0, 0);
INSERT INTO loans VALUES (27, 1, 15, DATE '2025-02-02', DATE '2025-03-31', 2, 7.1);
INSERT INTO loans VALUES (28, 9, 3, DATE '2025-02-14', DATE '2025-03-03', 0, 0);
INSERT INTO loans VALUES (29, 12, 14, DATE '2025-02-27', DATE '2025-06-10', 3, 12.4);
INSERT INTO loans VALUES (30, 10, 23, DATE '2025-03-08', DATE '2025-04-14', 1, 2.5);
INSERT INTO loans VALUES (31, 7, 10, DATE '2025-03-21', DATE '2025-04-08', 0, 0);
INSERT INTO loans VALUES (32, 3, 11, DATE '2025-04-04', DATE '2025-05-19', 2, 1.8);
INSERT INTO loans VALUES (33, 14, 7, DATE '2025-04-15', DATE '2025-05-06', 0, 0);
INSERT INTO loans VALUES (34, 19, 6, DATE '2025-04-28', DATE '2025-06-16', 1, 4.4);
INSERT INTO loans VALUES (35, 15, 18, DATE '2025-05-09', DATE '2025-06-02', 0, 0);
INSERT INTO loans VALUES (36, 5, 4, DATE '2025-05-20', DATE '2025-07-14', 2, 2.2);
INSERT INTO loans VALUES (37, 11, 1, DATE '2025-06-01', NULL, 0, 24.9);
INSERT INTO loans VALUES (38, 16, 10, DATE '2025-06-14', DATE '2025-08-25', 3, 6.8);
INSERT INTO loans VALUES (39, 17, 19, DATE '2025-06-27', DATE '2025-07-21', 0, 0);
INSERT INTO loans VALUES (40, 6, 7, DATE '2025-07-08', DATE '2025-08-29', 2, 3.1);
INSERT INTO loans VALUES (41, 2, 15, DATE '2025-07-19', DATE '2025-09-22', 3, 9.5);
INSERT INTO loans VALUES (42, 8, 8, DATE '2025-08-02', DATE '2025-08-26', 0, 0);
INSERT INTO loans VALUES (43, 10, 21, DATE '2025-08-15', DATE '2025-09-30', 1, 4.1);
INSERT INTO loans VALUES (44, 19, 23, DATE '2025-08-29', DATE '2025-09-15', 0, 0);
INSERT INTO loans VALUES (45, 4, 10, DATE '2025-09-10', DATE '2025-10-27', 1, 1.1);
INSERT INTO loans VALUES (46, 7, 21, DATE '2025-09-23', DATE '2025-10-14', 0, 0);
INSERT INTO loans VALUES (47, 12, 11, DATE '2025-10-04', DATE '2025-11-17', 1, 0.8);
INSERT INTO loans VALUES (48, 14, 2, DATE '2025-10-16', NULL, 1, 0);
INSERT INTO loans VALUES (49, 15, 3, DATE '2025-10-29', DATE '2025-11-20', 0, 0);
INSERT INTO loans VALUES (50, 9, 13, DATE '2025-11-07', NULL, 0, 0);
INSERT INTO loans VALUES (51, 16, 15, DATE '2025-11-18', NULL, 0, 0);
INSERT INTO loans VALUES (52, 17, 10, DATE '2025-11-30', NULL, 0, 0);
INSERT INTO loans VALUES (53, 19, 4, DATE '2025-12-12', NULL, 0, 0);`,
  schema: {
    members: ['member_id', 'name', 'city', 'joined_on', 'tier'],
    books: ['book_id', 'title', 'author', 'genre', 'price', 'copies', 'rating'],
    loans: ['loan_id', 'member_id', 'book_id', 'loan_date', 'return_date', 'renewals', 'fine'],
  },
  types: {
    members: ['NUMBER(4)', 'VARCHAR2(40)', 'VARCHAR2(30)', 'DATE', 'NUMBER(1)'],
    books: ['NUMBER(4)', 'VARCHAR2(60)', 'VARCHAR2(40)', 'VARCHAR2(20)', 'NUMBER(6,2)', 'NUMBER(3)', 'NUMBER(3,1)'],
    loans: ['NUMBER(5)', 'NUMBER(4)', 'NUMBER(4)', 'DATE', 'DATE', 'NUMBER(1)', 'NUMBER(6,2)'],
  },
  join: 'SELECT <columns>\nFROM loans l\nJOIN books b ON b.book_id = l.book_id;',
};
if (typeof module !== 'undefined') module.exports = GAME_COMP_DBS.library;
