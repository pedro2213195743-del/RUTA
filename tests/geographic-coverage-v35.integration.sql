-- RUTA v35 (Fase 7): Pruebas de integración SQL para cobertura geográfica oficial INEGI
-- (217 municipios de Puebla + 60 municipios de Tlaxcala = 277 municipios, punto inicial San Bernabé Temoxtitla, Ocoyucan, Puebla).

BEGIN;

DO $$
DECLARE
  v_puebla_count INT;
  v_tlaxcala_count INT;
  v_total_count INT;
  v_missing_puebla INT;
  v_missing_tlaxcala INT;
  v_hub RECORD;
  v_pass UUID;
  v_ride UUID;
  v_rejected BOOLEAN;
BEGIN
  -- 1. Conteos exactos por entidad federativa
  SELECT COUNT(*)::int INTO v_puebla_count FROM coverage_municipalities WHERE state_code = '21' AND state_name = 'Puebla';
  SELECT COUNT(*)::int INTO v_tlaxcala_count FROM coverage_municipalities WHERE state_code = '29' AND state_name = 'Tlaxcala';
  SELECT COUNT(*)::int INTO v_total_count FROM coverage_municipalities;

  IF v_puebla_count <> 217 THEN
    RAISE EXCEPTION 'TEST FAILED: Puebla debe tener exactamente 217 municipios, encontrados %', v_puebla_count;
  END IF;
  IF v_tlaxcala_count <> 60 THEN
    RAISE EXCEPTION 'TEST FAILED: Tlaxcala debe tener exactamente 60 municipios, encontrados %', v_tlaxcala_count;
  END IF;
  IF v_total_count <> 277 THEN
    RAISE EXCEPTION 'TEST FAILED: el catálogo total debe tener 277 municipios, encontrados %', v_total_count;
  END IF;

  -- 2. Verificar secuencia continua sin huecos INEGI 21001..21217 y 29001..29060
  SELECT COUNT(*)::int INTO v_missing_puebla
  FROM generate_series(1, 217) AS s(n)
  WHERE NOT EXISTS (
    SELECT 1 FROM coverage_municipalities WHERE inegi_code = '21' || LPAD(s.n::text, 3, '0')
  );
  IF v_missing_puebla <> 0 THEN
    RAISE EXCEPTION 'TEST FAILED: faltan % claves INEGI en Puebla (21001..21217)', v_missing_puebla;
  END IF;

  SELECT COUNT(*)::int INTO v_missing_tlaxcala
  FROM generate_series(1, 60) AS s(n)
  WHERE NOT EXISTS (
    SELECT 1 FROM coverage_municipalities WHERE inegi_code = '29' || LPAD(s.n::text, 3, '0')
  );
  IF v_missing_tlaxcala <> 0 THEN
    RAISE EXCEPTION 'TEST FAILED: faltan % claves INEGI en Tlaxcala (29001..29060)', v_missing_tlaxcala;
  END IF;

  -- 3. Verificar punto de operación inicial: San Bernabé Temoxtitla, Ocoyucan, Puebla (21106)
  SELECT * INTO v_hub FROM coverage_municipalities WHERE is_initial_hub = TRUE;
  IF v_hub.inegi_code <> '21106'
     OR v_hub.name <> 'Ocoyucan'
     OR v_hub.state_name <> 'Puebla'
     OR v_hub.initial_locality <> 'San Bernabé Temoxtitla' THEN
    RAISE EXCEPTION 'TEST FAILED: punto inicial incorrecto: %', v_hub;
  END IF;

  -- Impedir marcar un segundo punto inicial simultáneo
  v_rejected := FALSE;
  BEGIN
    UPDATE coverage_municipalities SET is_initial_hub = TRUE WHERE inegi_code = '21114';
  EXCEPTION WHEN unique_violation THEN
    v_rejected := TRUE;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'TEST FAILED: se permitió definir más de un punto inicial simultáneo';
  END IF;

  -- 4. Validar integridad referencial de municipios en viajes (ej. Ocoyucan 21106 -> Tlaxcala 29033)
  INSERT INTO users(full_name) VALUES ('Pasajero Cobertura SQL') RETURNING id INTO v_pass;

  INSERT INTO rides(
    passenger_id, origin_label, destination_label,
    origin_lat, origin_lng, destination_lat, destination_lng,
    origin_municipality_code, destination_municipality_code,
    route_polyline, route_meters, quoted_price_mxn, tariff_mxn_per_km, passenger_count
  )
  VALUES (
    v_pass,
    'San Bernabé Temoxtitla, Ocoyucan, Puebla',
    'Tlaxcala de Xicohténcatl, Tlaxcala',
    18.9692, -98.2481, 19.3182, -98.2375,
    '21106', '29033',
    'poly-pue-tlax', 42800, 642.00, 15.00, 2
  )
  RETURNING id INTO v_ride;

  -- Rechazar municipio inexistente o fuera de Puebla/Tlaxcala (ej. 09001)
  v_rejected := FALSE;
  BEGIN
    INSERT INTO rides(
      passenger_id, origin_label, destination_label,
      origin_lat, origin_lng, destination_lat, destination_lng,
      origin_municipality_code, destination_municipality_code,
      route_polyline, route_meters, quoted_price_mxn, tariff_mxn_per_km, passenger_count
    )
    VALUES (
      v_pass, 'Origen inválido', 'Destino inválido',
      18.9692, -98.2481, 19.3182, -98.2375,
      '09001', '29033',
      'poly-bad-mun', 1000, 15.00, 15.00, 1
    );
  EXCEPTION WHEN foreign_key_violation THEN
    v_rejected := TRUE;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'TEST FAILED: se permitió registrar un municipio fuera del catálogo oficial INEGI 217+60';
  END IF;

  RAISE NOTICE 'RUTA v35 Fase 7 geographic coverage (217 Puebla + 60 Tlaxcala) checks passed';
END $$;

ROLLBACK;
