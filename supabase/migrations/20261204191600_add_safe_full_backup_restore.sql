CREATE OR REPLACE FUNCTION public.sa_restore_full_backup(p_backup_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_me uuid := public.sa_require(); v_snapshot jsonb; r record; v_pk_cols text; v_updates text; v_rows jsonb;
BEGIN
  SELECT snapshot INTO v_snapshot FROM public.platform_full_backups WHERE id=p_backup_id;
  IF v_snapshot IS NULL OR v_snapshot->>'format'<>'minha-barbearia-full-backup' THEN RAISE EXCEPTION 'Backup completo não encontrado ou formato inválido'; END IF;
  IF jsonb_typeof(v_snapshot->'tables')<>'object' THEN RAISE EXCEPTION 'O arquivo não contém tabelas restauráveis'; END IF;
  FOR r IN
    WITH RECURSIVE walk(tbl,depth,path) AS (
      SELECT c.oid,0,ARRAY[c.oid] FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relname<>'platform_full_backups'
      UNION ALL
      SELECT con.conrelid,w.depth+1,w.path||con.conrelid FROM walk w
       JOIN pg_constraint con ON con.confrelid=w.tbl AND con.contype='f'
       JOIN pg_class child ON child.oid=con.conrelid JOIN pg_namespace ns ON ns.oid=child.relnamespace
       WHERE ns.nspname='public' AND child.relname<>'platform_full_backups' AND NOT con.conrelid=ANY(w.path)
    )
    SELECT c.relname,max(w.depth) dependency_depth FROM walk w JOIN pg_class c ON c.oid=w.tbl
     GROUP BY c.relname ORDER BY dependency_depth,c.relname
  LOOP
    v_rows:=v_snapshot->'tables'->r.relname;
    IF v_rows IS NULL OR jsonb_typeof(v_rows)<>'array' OR jsonb_array_length(v_rows)=0 THEN CONTINUE; END IF;
    SELECT string_agg(format('%I',a.attname),', ' ORDER BY k.ord),
      string_agg(format('%I = EXCLUDED.%I',a.attname,a.attname),', ' ORDER BY a.attnum)
      FILTER(WHERE NOT a.attname=ANY(SELECT pa.attname FROM pg_index pi
        CROSS JOIN LATERAL unnest(pi.indkey) WITH ORDINALITY AS pk(attnum,ord)
        JOIN pg_attribute pa ON pa.attrelid=pi.indrelid AND pa.attnum=pk.attnum
        WHERE pi.indrelid=format('public.%I',r.relname)::regclass AND pi.indisprimary))
      INTO v_pk_cols,v_updates
      FROM pg_index i CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum,ord)
      JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=k.attnum
      WHERE i.indrelid=format('public.%I',r.relname)::regclass AND i.indisprimary;
    IF v_pk_cols IS NULL THEN RAISE EXCEPTION 'A tabela public.% não possui chave primária',r.relname; END IF;
    IF v_updates IS NULL THEN
      EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_recordset(NULL::public.%I,$1) ON CONFLICT (%s) DO NOTHING',r.relname,r.relname,v_pk_cols) USING v_rows;
    ELSE
      EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_recordset(NULL::public.%I,$1) ON CONFLICT (%s) DO UPDATE SET %s',r.relname,r.relname,v_pk_cols,v_updates) USING v_rows;
    END IF;
  END LOOP;
  INSERT INTO public.platform_control_audit(section,action,previous_value,new_value,changed_by)
  VALUES('backup','full_backup_restored',jsonb_build_object('backup_id',p_backup_id),jsonb_build_object('restored_at',now()),v_me);
END; $$;
REVOKE ALL ON FUNCTION public.sa_restore_full_backup(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sa_restore_full_backup(uuid) TO authenticated;
