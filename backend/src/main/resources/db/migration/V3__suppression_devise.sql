-- L'euro est la seule devise gérée : la colonne devise des comptes, jamais
-- prise en compte dans les totaux ni les rapports, est retirée.
-- SQL commun à PostgreSQL et à H2 en mode PostgreSQL.
alter table comptes drop column currency;
