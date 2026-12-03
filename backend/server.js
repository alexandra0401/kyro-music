const config = require('./src/config');

const { errores, avisos } = config.validarConfiguracion();
avisos.forEach((a) => console.warn('⚠️  ' + a));
if (errores.length) {
  console.error('\n❌ Configuración de producción incompleta:\n' + errores.map((e) => '   - ' + e).join('\n') + '\n');
  process.exit(1);
}

const { iniciar, db } = require('./src/db');

iniciar()
  .then(async () => {
    const app = require('./src/app');
    const { n } = await db.prepare('SELECT COUNT(*) n FROM usuarios').get();
    app.listen(config.PUERTO, () => {
      console.log(`Kyro Music en ${config.APP_URL} (puerto ${config.PUERTO})`);

      console.log(`Base de datos: ${db.archivoBD}  (${n} cuenta${n === 1 ? '' : 's'} guardada${n === 1 ? '' : 's'})`);
    });
  })
  .catch((error) => {
    console.error('\n❌ No se pudo iniciar la base de datos:\n   ' + error.message + '\n');
    process.exit(1);
  });
