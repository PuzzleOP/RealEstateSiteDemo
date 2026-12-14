const fs=require('fs'),cp=require('child_process'),path=require('path')
process.chdir(__dirname)
const read=f=>fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'')
const original=read('../Paragon LIC.html')
const embedded=original.split('<div id="plates">')[1].split('</div>')[0]
const plates=embedded.replace(/<img [^>]*data-key="([^"]+)"[^>]+>/g,(tag,key)=>{
 let file='Overrides/'+key+(key.includes('.')?'':'.png')
 return fs.existsSync(file)?tag.replace(/base64,[^"]+/,'base64,'+fs.readFileSync(file).toString('base64')):tag
})
const cmd=process.env.ESBUILD_BINARY_PATH||path.resolve('node_modules/esbuild/bin/esbuild')
const compile=(name)=>cp.execFileSync(cmd,[name,'--bundle','--minify','--format=iife','--legal-comments=none'],{encoding:'utf8',maxBuffer:8e6})
const build=(name)=>process.env.ESBUILD_BINARY_PATH?compile(name):require('esbuild').buildSync({entryPoints:[name],bundle:true,minify:true,format:'iife',legalComments:'none',write:false}).outputFiles[0].text
fs.writeFileSync('worker-source.js','export default '+JSON.stringify(build('room-worker.js'))+';\n')
fs.writeFileSync('main.js',read('app.js')+'\n'+read('controls.js'))
let html=read('shell.html').replace('<!--STYLES-->',()=>read('style.css')).replace('<!--PLATES-->',()=>plates).replace('<!--DIALOGS-->',()=>read('overlay.html')).replace('<!--GALLERY-->',()=>read('gallery.json')).replace('<!--CODE-->',()=>build('main.js').replace(/<\/script/gi,'<\\/script'))
fs.writeFileSync('../Paragon LIC updated.html',html)
console.log('Built Paragon LIC updated.html')

