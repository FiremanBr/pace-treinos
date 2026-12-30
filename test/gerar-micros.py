# Gera docs/micros.js. Uso: python3 test/gerar-micros.py <Taco_4a_edicao_2011.xls>
# Fibra (g), cálcio (mg) e ferro (mg) por 100 g. NA e Tr (não se aplica, traço) = 0; vazio e "*" = sem dado (null).
# Sódio fica de fora: a TACO analisa quase tudo sem sal, e a soma sairia muito abaixo do que a pessoa come.
import json, pathlib, sys, xlrd
# itens fora da TACO: médias aproximadas, como em gerar-alimentos.py
EST = """e1 0 115 0.1|e2 0 118 0.1|e3 0 120 0.1|e4 0 60 0.1|e5 1.8 7 1.3|e6 0.8 10 0.8|e7 1.2 90 1|e8 2 180 1.8|e9 1.3 90 2|e10 1.3 80 2|e11 1.2 60 1.8|e12 1.5 190 1.8|e13 2.7 130 3|e14 2.2 130 3|e15 0 450 1.5|e16 7 60 3|e17 6 45 1.8|e18 4 20 1.5|e19 7.6 49 2.9|e20 0.7 128 0.1|e21 0 5 0.1|e22 0 130 0.3|e23 1 130 0.8|e24 0 8 0.4|e25 0 0 0|e26 0 5 0.1|e27 0 3 0|e28 0 0 0|e29 5 40 2|e30 6 200 2|e31 0 0 0|e32 0 100 0.1|e33 0 120 0.1|e34 0.8 15 0.5|e35 1.8 25 1.8|e36 2.5 40 2|e37 1.5 40 1.5|e38 1.5 40 1.5|e39 0.5 60 0.4|e40 1.4 25 0.3|e41 1.3 15 0.4|e42 0.4 8 0.4|e43 0.3 15 0.4|e44 4 60 1.6|e45 1.5 15 0.8|e46 0 30 1.2|e47 0.9 80 1.4|e48 2.5 45 1.3|e49 1.2 50 1|e50 1.3 50 1.3|e51 0.8 50 0.9|e52 1 15 0.3|e53 0 3 0|e54 4 50 1.9|e55 8 39 1|e56 0.9 80 0.2|e57 0 5 0|e58 0 0 0|e59 0 0 0|e60 1 40 1.2|e61 2 50 2|e62 1 90 1.3|e63 0 90 0.2|e64 0.5 90 0.6|e65 7 43 0.9|e66 8 100 3.5"""
v = lambda x, c: round(max(x, 0), c) if isinstance(x, (int, float)) else 0 if x.strip() in ('NA', 'Tr') else None
wb = xlrd.open_workbook(sys.argv[1]).sheet_by_index(0); d = {}
for l in (wb.row_values(r) for r in range(wb.nrows)):
    if isinstance(l[0], float) and isinstance(l[3], (int, float)): d[str(int(l[0]))] = [v(l[9], 1), v(l[11], 0) if v(l[11], 0) is None else int(v(l[11], 0)), v(l[16], 1)]
for x in EST.split('|'): i, *n = x.split(); d[i] = [float(k) for k in n]
j = lambda x: 'null' if x is None else f'{x:g}'
(pathlib.Path(__file__).resolve().parent.parent / 'docs/micros.js').write_text("""// Gerado por test/gerar-micros.py: não edite à mão.
// id do alimento: [fibra (g), cálcio (mg), ferro (mg)] por 100 g. TACO, 4ª ed. (NEPA/UNICAMP, 2011); ids "e..." são médias aproximadas; null = sem dado.
export const MICROS = {""" + ','.join(f'{i}:[{",".join(map(j, n))}]' for i, n in d.items()) + '};\n')
print(len(d), 'alimentos')
