import json, subprocess, time, sys, pathlib
from playwright.sync_api import sync_playwright

WEB = pathlib.Path(__file__).resolve().parent.parent / 'docs'
STUB = (pathlib.Path(__file__).parent / 'stub-supabase.js').read_text()
OUT = pathlib.Path('/tmp/shots'); OUT.mkdir(exist_ok=True)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8765', '-d', str(WEB)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)

def fake_api(route):
    body = json.loads(route.request.post_data or '{}')
    a = body.get('action')
    if a == 'enviar':
        res = {'ok': True, 'resultado': {i: 'ok' for i in body.get('ids', [])}}
    elif a == 'acesso':
        res = {'ativo': True, 'admin': True}
    elif a in ('alunos_listar', 'aluno_salvar', 'hotmart_salvar'):
        res = {'alunos': [{'email': 'maria@exemplo.com', 'nome': 'Maria Souza', 'origem': 'hotmart', 'status': 'ativo', 'tem_conta': True},
                          {'email': 'carlos@exemplo.com', 'nome': None, 'origem': 'direto', 'status': 'pausado', 'tem_conta': False}],
               'hotmart_configurado': a == 'hotmart_salvar', 'webhook_url': 'https://exemplo.supabase.co/functions/v1/corrida-api'}
    elif a == 'sincronizar':
        res = {'ok': True, 'novas': 0, 'atividades': [], 'enviados': 0}
    else:
        res = {'ok': True, 'nome': 'José', 'atleta': 'i123456', 'excluidos': 0}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(res), headers={'Access-Control-Allow-Origin': '*'})

erros = []
with sync_playwright() as p:
    b = p.chromium.launch()
    def nova(init=''):
        pg = b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and erros.append(m.text))
        pg.route('https://cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=STUB))
        pg.route('**/functions/v1/**', fake_api)
        if init: pg.add_init_script(init)
        pg.goto('http://localhost:8765/')
        pg.wait_for_timeout(600)
        return pg

    pg = nova('window.__LOGOUT = true')
    pg.screenshot(path=str(OUT / '0-login.png'))
    pg.close()

    pg = nova()
    pg.screenshot(path=str(OUT / '1-hoje-vazio.png'), full_page=True)
    pg.click('[data-acao="novo-bloco"]'); pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / '2-novo-bloco.png'))
    pg.click('#form-bloco button.prim'); pg.wait_for_timeout(600)
    pg.screenshot(path=str(OUT / '3-plano.png'), full_page=True)
    pg.click('.item[data-treino]:nth-of-type(2)'); pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / '4-treino.png'))
    pg.click('#sheet', position={'x': 10, 'y': 10}); pg.wait_for_timeout(200)
    pg.click('[data-aba="perfil"]'); pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / '5-perfil.png'), full_page=True)

    # cenário conectado com treinos e feedback
    db = pg.evaluate('JSON.stringify(window.__DB)')
    d = json.loads(db)
    tiros = next(t for t in d['corrida_treinos'] if t['tipo'] == 'tiros')
    tiros['status'] = 'realizado'
    reps = [{'n': i + 1, 'dist_m': 400, 'tempo_s': 103, 'pace': pc, 'fc': 165, 'status': 'alvo' if 253 <= pc <= 264 else 'lento'} for i, pc in enumerate([256, 257, 258, 258, 259, 260, 266, 268])]
    d['corrida_atividades'] = [{'id': 'a1', 'treino_id': tiros['id'], 'data': tiros['data'], 'nome': 'Corrida', 'distancia_m': 8420, 'tempo_mov_s': 2950, 'pace_s_km': 350, 'fc_media': 149, 'fc_max': 178, 'intervals_activity_id': 'i999',
        'fb': {'nota': 82, 'resumo': 'Sessão de qualidade bem executada.', 'sugestao': 'Mantenha a progressão do bloco como está.',
               'pontos': [{'tipo': 'ok', 'texto': 'Volume cumprido: 8,42 de 8,4 km.'}, {'tipo': 'info', 'texto': '6 de 8 tiros na faixa 4:13–4:21/km (média 4:20/km).'}, {'tipo': 'alerta', 'texto': 'Queda de 6 s/km da primeira para a segunda metade.'}],
               'detalhes': {'reps': reps, 'alvo': {'min': 253, 'max': 261}, 'vdot_sugerido': 42.3}}}]
    d['corrida_perfil'][0]['intervals_athlete_id'] = 'i123456'
    pg.close()
    pg = nova('window.__DB = ' + json.dumps(d))
    pg.screenshot(path=str(OUT / '6-hoje-conectado.png'), full_page=True)
    pg.click('[data-acao="carga"]'); pg.wait_for_timeout(300)
    pg.fill('#form-carga [name=an]', '120'); pg.fill('#form-carga [name=aa]', '380'); pg.fill('#form-carga [name=ab]', '90')
    pg.fill('#form-carga [name=min]', '250'); pg.fill('#form-carga [name=max]', '520')
    pg.screenshot(path=str(OUT / '9-form-carga.png'))
    pg.click('#form-carga button'); pg.wait_for_timeout(800)
    pg.screenshot(path=str(OUT / '10-hoje-carga.png'), full_page=True)
    pg.click('[data-aba="feedbacks"]'); pg.wait_for_timeout(300)
    pg.click('.item[data-atividade]'); pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / '7-feedback.png'))
    pg.click('#sheet', position={'x': 10, 'y': 10})
    pg.set_viewport_size({'width': 1280, 'height': 860})
    pg.click('[data-aba="hoje"]'); pg.wait_for_timeout(300)
    pg.screenshot(path=str(OUT / '8-desktop.png'))
    b.close()
srv.terminate()
print('ERROS:', erros or 'nenhum')
