-- Run on a disposable database after the migrations. Fixtures roll back.
\set ON_ERROR_STOP on
BEGIN;
CREATE FUNCTION pg_temp.u(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$$ SELECT lpad(n::text,32,'0')::uuid $$;
SET LOCAL search_path = pg_temp, public;
CREATE FUNCTION pg_temp.reject(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE statement;
    SET CONSTRAINTS ALL IMMEDIATE;
    RAISE EXCEPTION 'expected SQLSTATE % for %', expected, statement;
EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE <> expected THEN RAISE; END IF;
END;
$$;

INSERT INTO tenant VALUES (pg_temp.u(1),'Lot A'),(pg_temp.u(2),'Lot B');
INSERT INTO account (tenant_id,id,login,password_hash,role)
VALUES (pg_temp.u(1),pg_temp.u(3),'admin.a','fixture','admin'),
       (pg_temp.u(2),pg_temp.u(4),'admin.b','fixture','admin');
INSERT INTO settings (tenant_id,changed_by,changed_at)
VALUES (pg_temp.u(1),pg_temp.u(3),now()),(pg_temp.u(2),pg_temp.u(4),now());
INSERT INTO vehicle (tenant_id,id,plate,plate_status,category_code,driver)
VALUES (pg_temp.u(1),pg_temp.u(5),'FOREIGN1','plated','sedan','A'),
       (pg_temp.u(2),pg_temp.u(6),'FOREIGN1','plated','sedan','B'),
       (pg_temp.u(1),pg_temp.u(7),'OTHER','plated','sedan','C');
SELECT pg_temp.reject($q$UPDATE vehicle SET plate='FOREIGN1' WHERE id=pg_temp.u(7)$q$, '23505');
SELECT pg_temp.reject($q$UPDATE settings SET changed_by=pg_temp.u(4) WHERE tenant_id=pg_temp.u(1)$q$, '23503');

-- A known vehicle ID from B cannot become part of A's movement history.
SELECT pg_temp.reject($q$INSERT INTO presence_event
    (tenant_id,vehicle_id,actor_id,recorded_at,kind,next_area,reason,plate_snapshot,category_code)
    VALUES (pg_temp.u(1),pg_temp.u(6),pg_temp.u(3),now(),'reconcile','general','physical check','FOREIGN1','sedan')$q$,
    '23503');

INSERT INTO visit (tenant_id,id,vehicle_id,entered_at,entry_actor,state,plate_snapshot,category_code,daily_rate,coverage_id)
VALUES (pg_temp.u(1),pg_temp.u(8),pg_temp.u(5),now(),pg_temp.u(3),'inside','FOREIGN1','sedan',40,pg_temp.u(9));
INSERT INTO daily_coverage VALUES (pg_temp.u(1),pg_temp.u(9),pg_temp.u(5),pg_temp.u(8),now(),now()+interval '24 hours',1);
INSERT INTO presence_event (tenant_id,id,vehicle_id,visit_id,actor_id,recorded_at,kind,next_area,plate_snapshot,category_code)
VALUES (pg_temp.u(1),pg_temp.u(10),pg_temp.u(5),pg_temp.u(8),pg_temp.u(3),now(),'entry','general','FOREIGN1','sedan');
INSERT INTO presence VALUES (pg_temp.u(1),pg_temp.u(5),pg_temp.u(8),pg_temp.u(10),'general','ordinary');
INSERT INTO charge (tenant_id,id,visit_id,kind,starts_at,ends_at,unit_price,due)
VALUES (pg_temp.u(1),pg_temp.u(11),pg_temp.u(8),'daily',now(),now()+interval '24 hours',40,40);
-- One USD plus C$10 costs C$40 and yields C$7 change (delta +0.37557).
INSERT INTO collection VALUES (pg_temp.u(1),pg_temp.u(12),pg_temp.u(3),NULL,now(),40,36.62443,7,0.37557);
INSERT INTO tender (tenant_id,collection_id,method,currency,amount) VALUES
(pg_temp.u(1),pg_temp.u(12),'cash','USD',1),(pg_temp.u(1),pg_temp.u(12),'cash','NIO',10);
INSERT INTO allocation VALUES (pg_temp.u(1),pg_temp.u(13),pg_temp.u(12),pg_temp.u(11),40);
SET CONSTRAINTS ALL IMMEDIATE;
SELECT pg_temp.reject($q$UPDATE collection SET change_nio=8$q$, '23514');
SELECT pg_temp.reject($q$INSERT INTO tender (tenant_id,collection_id,method,currency,amount)
VALUES (pg_temp.u(1),pg_temp.u(12),'cash','USD',1)$q$,'23514');

INSERT INTO subscription VALUES (pg_temp.u(1),pg_temp.u(14));
INSERT INTO vehicle_link (tenant_id,subscription_id,vehicle_id,starts_at)
VALUES (pg_temp.u(1),pg_temp.u(14),pg_temp.u(5),now()),(pg_temp.u(1),pg_temp.u(14),pg_temp.u(7),now());
INSERT INTO subscription_period VALUES (pg_temp.u(1),pg_temp.u(15),pg_temp.u(14),now(),now()+interval '7 days','weekly',280,'purchase',pg_temp.u(3),now());
SELECT pg_temp.reject($q$INSERT INTO subscription_period SELECT tenant_id,pg_temp.u(16),subscription_id,starts_at,ends_at,plan,price,origin,actor_id,recorded_at FROM subscription_period$q$,'23514');
INSERT INTO presence_event (tenant_id,id,vehicle_id,actor_id,recorded_at,kind,next_area,reason,plate_snapshot,category_code)
VALUES (pg_temp.u(1),pg_temp.u(17),pg_temp.u(7),pg_temp.u(3),now(),'reconcile','general','physical check','OTHER','sedan');
SELECT pg_temp.reject($q$INSERT INTO presence VALUES (pg_temp.u(1),pg_temp.u(7),NULL,pg_temp.u(17),'general','paper')$q$,'23514');
UPDATE settings SET capacity=0 WHERE tenant_id=pg_temp.u(1);
SELECT pg_temp.reject($q$UPDATE presence SET area='covered'$q$,'23514');
SELECT pg_temp.reject($q$INSERT INTO presence_event (tenant_id,vehicle_id,actor_id,recorded_at,kind,prior_area,reason,plate_snapshot,category_code)
VALUES (pg_temp.u(1),pg_temp.u(7),pg_temp.u(3),now(),'paper_departure','general','ledger','OTHER','sedan')$q$,'23514');
INSERT INTO charge (tenant_id,id,period_id,kind,starts_at,ends_at,unit_price,due)
VALUES (pg_temp.u(1),pg_temp.u(19),pg_temp.u(15),'subscription',now(),now()+interval '7 days',280,280);
INSERT INTO credit (tenant_id,id,allocation_id,charge_id,amount,eligible_from,eligible_until,actor_id,recorded_at)
VALUES (pg_temp.u(1),pg_temp.u(20),pg_temp.u(13),pg_temp.u(19),40,now(),now()+interval '24 hours',pg_temp.u(3),now());
SELECT pg_temp.reject($q$INSERT INTO credit SELECT tenant_id,pg_temp.u(21),allocation_id,charge_id,amount,eligible_from,eligible_until,actor_id,recorded_at,NULL FROM credit$q$,'23514');
INSERT INTO operation_result VALUES (pg_temp.u(1),pg_temp.u(3),pg_temp.u(18),'entry',decode(repeat('00',32),'hex'),'{}',now());
SELECT pg_temp.reject($q$INSERT INTO operation_result SELECT * FROM operation_result$q$, '23505');
ROLLBACK;
\echo M3 schema checks passed
