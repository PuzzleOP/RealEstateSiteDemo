PARAGON LIC    /    EDITING THE WALKTHROUGH

Keep this folder alongside Paragon LIC.html. The original HTML contains the image library. It works offline without any build step.

To edit, install Node.js and run npm install followed by npm run build from this folder. The build creates Paragon LIC updated.html next to the original. It leaves the original file intact.

all.js defines the five records, footprints, room divisions and camera stops. Coordinates reference the scaled published plan drawings. Keep the residence order consistent with the site markers, keys c0 through c4 and plan names.

site.js defines the façade, street layout, window anchors and cameras. app.js handles projection, view selection and layout. controls.js handles motion timing and input. project.js manages shading, projected imagery and transitions. The same district is drawn behind the windows. ground.js, ground-mesh.js and ground-data.js supply land, streets and water. city.js reads blocks.js and draws the facades, balcony stacks and view-dependent glass. The roomsheet.png atlas contains four columns and four rows, with lit interiors on the top two rows. These rooms are illustrative. avenue.js adds trees, lighting and vehicles. horizon.js uses horizon-data.js and dusk.png for the distant skyline. map-ui.js controls the geographic labels. See Geography and sources.txt in the parent directory for projection and attribution.

condo.js and furniture.js build the furnishings. roomlight.js bakes lighting into a volume for each residence. finishing.js sets up the reflection probe, fixture lights and mirror. materials.js generates the artwork, grain, mineral patterns and fabrics. prefetch.js and room-worker.js prepare the models in the background. The build regenerates main.js and worker-source.js.

Edit style.css, shell.html, overlay.html and gallery.json for branding, controls, dialogs and image captions. To replace a picture, create an Overrides folder here. Use front.png, site.png, dusk.png, roomsheet.png, c0.png through c4.png or the original gallery or plan filename. Keep the aspect ratio, camera framing and file format consistent. Changing geometry may require matching new rendered views.

The Three.js license is included in the viewer.
Inside defaults to real-time geometry. geometry.js adds instanced detail, materials.js creates shared surface maps, and walk.js derives clearance from each apartment mesh. controls.js updates the camera from the pad and keyboard. realSky.js supplies the procedural sky and neighboring apartment windows for Inside. The separate cutaway uses glow0 through glow4 for tone corrections.
