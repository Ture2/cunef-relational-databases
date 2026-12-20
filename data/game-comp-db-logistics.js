'use strict';
/* Query for a Million, competitive side: the logistics centre database (docs/game-quiz.md §16). Every company and
   product is invented; the countries are real.
   An invented distribution centre over 2024 and 2025: 20 client companies, 24 stocked products, 53 shipments.
   The data is built for the questions:
     - clients 13, 18 and 20 never received a shipment; products 9, 17 and 22 were never shipped;
     - weight_kg is NULL (not weighed yet) for products 5, 9, 13 and 17; products 2, 12, 17 and 20 have stock 0;
     - invoice_total = quantity × unit_price, except shipments 18 and 46, invoiced at 90 % (a contract discount);
     - no ties on any column a question sorts or cuts by (ship_date, contract_date, unit_price, weight_kg, names).
   New rows in the questions: clients and products from 101, shipments from 1001.
   The hidden dataset the server also grades with is derived from `setup` by tools/comp-hidden/logistics.mjs. */
// eslint-disable-next-line no-var, no-use-before-define
var GAME_COMP_DBS = typeof GAME_COMP_DBS !== 'undefined' ? GAME_COMP_DBS : {};
GAME_COMP_DBS.logistics = {
  key: 'logistics',
  name: { en: 'Logistics centre', es: 'Centro logístico' },
  setup: `CREATE TABLE clients (
  client_id      NUMBER(4)    PRIMARY KEY,
  company        VARCHAR2(40) NOT NULL,
  country        VARCHAR2(30) NOT NULL,
  contract_date  DATE         NOT NULL,
  priority       NUMBER(1)    NOT NULL CHECK (priority BETWEEN 0 AND 3)
);
CREATE TABLE products (
  product_id  NUMBER(4)    PRIMARY KEY,
  name        VARCHAR2(60) NOT NULL UNIQUE,
  category    VARCHAR2(20) NOT NULL,
  unit_price  NUMBER(6,2)  NOT NULL,
  stock       NUMBER(4)    NOT NULL,
  weight_kg   NUMBER(4,1)
);
CREATE TABLE shipments (
  shipment_id    NUMBER(5)   PRIMARY KEY,
  client_id      NUMBER(4)   NOT NULL REFERENCES clients (client_id),
  product_id     NUMBER(4)   NOT NULL REFERENCES products (product_id),
  ship_date      DATE        NOT NULL,
  quantity       NUMBER(3)   NOT NULL,
  invoice_total  NUMBER(8,2) NOT NULL
);
INSERT INTO clients VALUES (1, 'Alcora Retail', 'Spain', DATE '2023-02-14', 2);
INSERT INTO clients VALUES (2, 'Brivio Forniture', 'Italy', DATE '2023-03-22', 1);
INSERT INTO clients VALUES (3, 'Maison Verlaine', 'France', DATE '2023-04-18', 3);
INSERT INTO clients VALUES (4, 'Grupo Tlaloc', 'Mexico', DATE '2023-06-05', 0);
INSERT INTO clients VALUES (5, 'Kessler Handel', 'Germany', DATE '2023-07-24', 2);
INSERT INTO clients VALUES (6, 'Tejo Distribuição', 'Portugal', DATE '2023-09-11', 1);
INSERT INTO clients VALUES (7, 'Pampa Insumos', 'Argentina', DATE '2023-10-26', 3);
INSERT INTO clients VALUES (8, 'Hermanos Ibarra', 'Spain', DATE '2023-12-07', 0);
INSERT INTO clients VALUES (9, 'Atelier Rocheval', 'France', DATE '2024-01-25', 1);
INSERT INTO clients VALUES (10, 'Andes Comercial', 'Chile', DATE '2024-02-19', 2);
INSERT INTO clients VALUES (11, 'Nordwerk Versand', 'Germany', DATE '2024-04-03', 0);
INSERT INTO clients VALUES (12, 'Comercial Huasteca', 'Mexico', DATE '2024-05-20', 1);
INSERT INTO clients VALUES (13, 'Douro Mercado', 'Portugal', DATE '2024-06-28', 0);
INSERT INTO clients VALUES (14, 'Mercantil Albufera', 'Spain', DATE '2024-08-12', 3);
INSERT INTO clients VALUES (15, 'Ponte Vecchio Trade', 'Italy', DATE '2024-09-16', 0);
INSERT INTO clients VALUES (16, 'Rambla Oriental', 'Uruguay', DATE '2024-11-05', 1);
INSERT INTO clients VALUES (17, 'Lumière Logistique', 'France', DATE '2025-01-21', 0);
INSERT INTO clients VALUES (18, 'Sierra Norte Supply', 'Spain', DATE '2025-03-10', 1);
INSERT INTO clients VALUES (19, 'Bajío Mayoreo', 'Mexico', DATE '2025-04-24', 2);
INSERT INTO clients VALUES (20, 'Elbtal Waren', 'Germany', DATE '2025-06-13', 0);
INSERT INTO products VALUES (1, 'Rugged Tablet T10', 'Electronics', 64.5, 14, 1.2);
INSERT INTO products VALUES (2, 'Barcode Scanner Pro', 'Electronics', 42, 0, 0.6);
INSERT INTO products VALUES (3, 'Thermal Label Printer', 'Electronics', 27.8, 31, 2.4);
INSERT INTO products VALUES (4, 'USB Charging Hub', 'Electronics', 11.6, 52, 0.4);
INSERT INTO products VALUES (5, 'Pallet Weighing Scale', 'Electronics', 52.3, 3, NULL);
INSERT INTO products VALUES (6, 'Folding Office Desk', 'Furniture', 33.6, 18, 21.5);
INSERT INTO products VALUES (7, 'Ergonomic Swivel Chair', 'Furniture', 37.9, 9, 14.8);
INSERT INTO products VALUES (8, 'Steel Filing Cabinet', 'Furniture', 16.7, 27, 32.6);
INSERT INTO products VALUES (9, 'Modular Shelf Unit', 'Furniture', 22.1, 5, NULL);
INSERT INTO products VALUES (10, 'Canned Tomato Case', 'Food', 5.5, 80, 9.6);
INSERT INTO products VALUES (11, 'Rice Sack 10 kg', 'Food', 7.3, 46, 10.2);
INSERT INTO products VALUES (12, 'Olive Oil Crate', 'Food', 14.6, 0, 18.4);
INSERT INTO products VALUES (13, 'Dried Pasta Box', 'Food', 9.9, 33, NULL);
INSERT INTO products VALUES (14, 'Insulin Cool Pack', 'Pharma', 71.2, 7, 3.1);
INSERT INTO products VALUES (15, 'First Aid Station', 'Pharma', 48.4, 22, 6.7);
INSERT INTO products VALUES (16, 'Sterile Glove Carton', 'Pharma', 29.5, 2, 4.3);
INSERT INTO products VALUES (17, 'Vaccine Fridge Kit', 'Pharma', 58.8, 0, NULL);
INSERT INTO products VALUES (18, 'Cotton Towel Bale', 'Textiles', 34.2, 16, 12.9);
INSERT INTO products VALUES (19, 'Hi-Vis Vest Pack', 'Textiles', 39.7, 12, 2.2);
INSERT INTO products VALUES (20, 'Wool Blanket Roll', 'Textiles', 21.3, 0, 7.5);
INSERT INTO products VALUES (21, 'Cordless Drill Set', 'Tools', 46.9, 20, 3.8);
INSERT INTO products VALUES (22, 'Socket Wrench Case', 'Tools', 41.6, 8, 5.4);
INSERT INTO products VALUES (23, 'Wooden Train Set', 'Toys', 45.3, 15, 2.9);
INSERT INTO products VALUES (24, 'Plush Bear Carton', 'Toys', 31.1, 24, 4.9);
INSERT INTO shipments VALUES (1, 1, 14, DATE '2024-01-16', 1, 71.2);
INSERT INTO shipments VALUES (2, 2, 1, DATE '2024-02-05', 1, 64.5);
INSERT INTO shipments VALUES (3, 3, 6, DATE '2024-02-21', 2, 67.2);
INSERT INTO shipments VALUES (4, 7, 10, DATE '2024-03-06', 3, 16.5);
INSERT INTO shipments VALUES (5, 4, 3, DATE '2024-03-19', 1, 27.8);
INSERT INTO shipments VALUES (6, 5, 23, DATE '2024-04-03', 1, 45.3);
INSERT INTO shipments VALUES (7, 10, 18, DATE '2024-04-15', 1, 34.2);
INSERT INTO shipments VALUES (8, 6, 8, DATE '2024-04-30', 2, 33.4);
INSERT INTO shipments VALUES (9, 2, 11, DATE '2024-05-13', 4, 29.2);
INSERT INTO shipments VALUES (10, 9, 7, DATE '2024-05-24', 1, 37.9);
INSERT INTO shipments VALUES (11, 7, 15, DATE '2024-06-07', 1, 48.4);
INSERT INTO shipments VALUES (12, 1, 4, DATE '2024-06-20', 3, 34.8);
INSERT INTO shipments VALUES (13, 11, 21, DATE '2024-07-01', 1, 46.9);
INSERT INTO shipments VALUES (14, 12, 2, DATE '2024-07-16', 1, 42);
INSERT INTO shipments VALUES (15, 3, 19, DATE '2024-07-31', 2, 79.4);
INSERT INTO shipments VALUES (16, 8, 10, DATE '2024-08-12', 1, 5.5);
INSERT INTO shipments VALUES (17, 14, 24, DATE '2024-08-27', 1, 31.1);
INSERT INTO shipments VALUES (18, 15, 1, DATE '2024-09-18', 1, 58.05);
INSERT INTO shipments VALUES (19, 5, 12, DATE '2024-10-04', 1, 14.6);
INSERT INTO shipments VALUES (20, 10, 4, DATE '2024-10-18', 2, 23.2);
INSERT INTO shipments VALUES (21, 16, 16, DATE '2024-11-07', 1, 29.5);
INSERT INTO shipments VALUES (22, 4, 5, DATE '2024-11-25', 1, 52.3);
INSERT INTO shipments VALUES (23, 6, 20, DATE '2024-12-04', 1, 21.3);
INSERT INTO shipments VALUES (24, 7, 6, DATE '2024-12-17', 1, 33.6);
INSERT INTO shipments VALUES (25, 2, 13, DATE '2024-12-30', 2, 19.8);
INSERT INTO shipments VALUES (26, 17, 10, DATE '2025-01-27', 1, 5.5);
INSERT INTO shipments VALUES (27, 1, 15, DATE '2025-02-03', 1, 48.4);
INSERT INTO shipments VALUES (28, 9, 3, DATE '2025-02-17', 1, 27.8);
INSERT INTO shipments VALUES (29, 12, 14, DATE '2025-02-26', 2, 142.4);
INSERT INTO shipments VALUES (30, 10, 23, DATE '2025-03-10', 1, 45.3);
INSERT INTO shipments VALUES (31, 7, 10, DATE '2025-03-24', 1, 5.5);
INSERT INTO shipments VALUES (32, 3, 11, DATE '2025-04-02', 1, 7.3);
INSERT INTO shipments VALUES (33, 14, 7, DATE '2025-04-16', 1, 37.9);
INSERT INTO shipments VALUES (34, 19, 6, DATE '2025-04-29', 1, 33.6);
INSERT INTO shipments VALUES (35, 15, 18, DATE '2025-05-12', 1, 34.2);
INSERT INTO shipments VALUES (36, 5, 4, DATE '2025-05-21', 2, 23.2);
INSERT INTO shipments VALUES (37, 11, 1, DATE '2025-06-03', 1, 64.5);
INSERT INTO shipments VALUES (38, 16, 10, DATE '2025-06-16', 5, 27.5);
INSERT INTO shipments VALUES (39, 17, 19, DATE '2025-06-30', 1, 39.7);
INSERT INTO shipments VALUES (40, 6, 7, DATE '2025-07-09', 1, 37.9);
INSERT INTO shipments VALUES (41, 2, 15, DATE '2025-07-21', 3, 145.2);
INSERT INTO shipments VALUES (42, 8, 8, DATE '2025-08-04', 1, 16.7);
INSERT INTO shipments VALUES (43, 10, 21, DATE '2025-08-18', 1, 46.9);
INSERT INTO shipments VALUES (44, 19, 23, DATE '2025-09-01', 1, 45.3);
INSERT INTO shipments VALUES (45, 4, 10, DATE '2025-09-12', 1, 5.5);
INSERT INTO shipments VALUES (46, 7, 21, DATE '2025-09-24', 1, 42.21);
INSERT INTO shipments VALUES (47, 12, 11, DATE '2025-10-06', 1, 7.3);
INSERT INTO shipments VALUES (48, 14, 2, DATE '2025-10-17', 1, 42);
INSERT INTO shipments VALUES (49, 15, 3, DATE '2025-10-30', 1, 27.8);
INSERT INTO shipments VALUES (50, 9, 13, DATE '2025-11-10', 1, 9.9);
INSERT INTO shipments VALUES (51, 16, 15, DATE '2025-11-19', 1, 48.4);
INSERT INTO shipments VALUES (52, 17, 10, DATE '2025-12-01', 1, 5.5);
INSERT INTO shipments VALUES (53, 19, 4, DATE '2025-12-11', 2, 23.2);
`,
  schema: {
    clients: ['client_id', 'company', 'country', 'contract_date', 'priority'],
    products: ['product_id', 'name', 'category', 'unit_price', 'stock', 'weight_kg'],
    shipments: ['shipment_id', 'client_id', 'product_id', 'ship_date', 'quantity', 'invoice_total'],
  },
  types: {
    clients: ['NUMBER(4)', 'VARCHAR2(40)', 'VARCHAR2(30)', 'DATE', 'NUMBER(1)'],
    products: ['NUMBER(4)', 'VARCHAR2(60)', 'VARCHAR2(20)', 'NUMBER(6,2)', 'NUMBER(4)', 'NUMBER(4,1)'],
    shipments: ['NUMBER(5)', 'NUMBER(4)', 'NUMBER(4)', 'DATE', 'NUMBER(3)', 'NUMBER(8,2)'],
  },
  join: 'SELECT <columns>\nFROM shipments s\nJOIN clients c ON c.client_id = s.client_id;',
};
if (typeof module !== 'undefined') module.exports = GAME_COMP_DBS.logistics;
