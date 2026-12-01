-- =====================================================================
-- SISTEM INFORMASI APRILIA KOST - SMBD
-- Master Database Initialization Script
-- Target DBMS: Microsoft SQL Server 2025
-- Target Database: aprilia_kost_smbd
-- =====================================================================
-- Urutan eksekusi:
-- 1. 01_schema_smbd.sql
-- 2. 03_functions_smbd.sql
-- 3. 02_views_smbd.sql
-- 4. 04_triggers_smbd.sql
-- 5. 05_procedures_smbd.sql
-- 6. 06_seeds_smbd.sql
--
-- CATATAN:
-- Jalankan file ini menggunakan SQLCMD Mode di SSMS atau sqlcmd CLI.
-- Pastikan seluruh file berada di folder db.
-- =====================================================================

IF DB_ID(N'aprilia_kost_smbd') IS NULL
BEGIN
    CREATE DATABASE [aprilia_kost_smbd];
END;
GO

USE [aprilia_kost_smbd];
GO

:r .\db\01_schema_smbd.sql
:r .\db\03_functions_smbd.sql
:r .\db\02_views_smbd.sql
:r .\db\04_triggers_smbd.sql
:r .\db\05_procedures_smbd.sql
:r .\db\06_seeds_smbd.sql
