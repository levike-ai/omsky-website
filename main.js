(function(){
  var EMAIL='omskylimited@yahoo.co.uk', WA='447453278554';
  var t=document.querySelector('.nav-toggle'), nav=document.getElementById('nav');
  t.addEventListener('click',function(){var o=nav.classList.toggle('open');t.setAttribute('aria-expanded',o)});
  nav.addEventListener('click',function(e){if(e.target.tagName==='A'){nav.classList.remove('open');t.setAttribute('aria-expanded','false')}});

  // hero showreel: stay paused (poster shown) when the visitor prefers reduced motion
  var heroVideo=document.querySelector('.hero-video');
  if(heroVideo){
    heroVideo.muted=true;
    var rm=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)');
    if(rm&&rm.matches){heroVideo.removeAttribute('autoplay');heroVideo.pause();}
    else{var pp=heroVideo.play();if(pp&&pp.catch)pp.catch(function(){});}
    var sound=document.getElementById('hero-sound');
    if(sound){
      var syncSound=function(){
        var on=!heroVideo.muted&&heroVideo.volume>0;
        sound.setAttribute('aria-pressed',on?'true':'false');
        sound.setAttribute('aria-label',on?'Mute — turn off video narration':'Sound on — turn on video narration');
        sound.querySelector('span').textContent=on?'Mute':'Sound on';
      };
      sound.addEventListener('click',function(){
        var turnOn=heroVideo.muted||heroVideo.volume===0;
        heroVideo.muted=!turnOn;
        if(turnOn){
          heroVideo.volume=1;
          var playing=heroVideo.play();
          if(playing&&playing.catch)playing.catch(function(){heroVideo.muted=true;syncSound();});
        }
        syncSound();
      });
      heroVideo.addEventListener('volumechange',syncSound);
      syncSound();
    }
  }

  // subtle reveal on scroll
  document.documentElement.classList.add('js');
  var revealEls=[].slice.call(document.querySelectorAll('.section-head, .card, .steps li, .about-text, .about-side, .featured-project, .gallery figure, .why-badge, .why-list, .review-card, .qc-text, .faq details, .contact-info, .form'));
  if('IntersectionObserver' in window && !(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)){
    var io=new IntersectionObserver(function(entries){entries.forEach(function(en){if(en.isIntersecting){en.target.classList.add('in');io.unobserve(en.target);}});},{rootMargin:'0px 0px -6% 0px',threshold:0.05});
    revealEls.forEach(function(el){
      var r=el.getBoundingClientRect();
      if(r.top < window.innerHeight*0.95){el.classList.add('in');}
      el.classList.add('reveal');io.observe(el);
    });
    // safety: never leave content hidden
    setTimeout(function(){revealEls.forEach(function(el){el.classList.add('in')})},4000);
  }

  document.getElementById('year').textContent=new Date().getFullYear();

  // preselect service from links like data-service="Quote Check"
  document.querySelectorAll('[data-service]').forEach(function(a){a.addEventListener('click',function(){document.getElementById('f-service').value=a.dataset.service})});

  var f=document.getElementById('quote-form'), err=document.getElementById('form-error');
  function collect(){
    var d={name:f.name.value.trim(),phone:f.phone.value.trim(),email:f.email.value.trim(),area:f.area.value.trim(),service:f.service.value,message:f.message.value.trim()};
    var miss=[];if(!d.name)miss.push('name');if(!d.phone)miss.push('phone');if(!d.message)miss.push('a few details about the job');
    if(miss.length){err.textContent='Please add your '+miss.join(', ')+'.';err.hidden=false;return null}
    err.hidden=true;return d;
  }
  function body(d){return 'Name: '+d.name+'\nPhone: '+d.phone+(d.email?'\nEmail: '+d.email:'')+(d.area?'\nTown / postcode: '+d.area:'')+'\nService: '+d.service+'\n\n'+d.message}
  f.addEventListener('submit',function(e){e.preventDefault();var d=collect();if(!d)return;
    location.href='mailto:'+EMAIL+'?subject='+encodeURIComponent('Quote request: '+d.service+' - '+d.name)+'&body='+encodeURIComponent(body(d)+'\n\n(I will attach a few photos of the space.)')});
  document.getElementById('wa-send').addEventListener('click',function(){var d=collect();if(!d)return;
    window.open('https://wa.me/'+WA+'?text='+encodeURIComponent('Hi Om & Sky Limited, quote request.\n'+body(d)),'_blank','noopener')});

  var reviewToggle=document.getElementById('reviews-toggle');
  var reviewMore=document.getElementById('reviews-show-more');
  var reviewFewer=document.getElementById('reviews-show-fewer');
  var reviewCount=document.getElementById('reviews-count');
  var reviewCards=[].slice.call(document.querySelectorAll('#reviews-grid .review-card'));
  var reviewShown=6;
  function renderReviews(){
    reviewCards.forEach(function(c,i){c.hidden=i>=reviewShown;});
    reviewMore.hidden=reviewShown>=reviewCards.length;
    reviewFewer.hidden=reviewShown<=6;
    reviewCount.textContent='Showing '+reviewShown+' of '+reviewCards.length+' reviews';
  }
  reviewToggle.hidden=false;
  renderReviews();
  reviewMore.addEventListener('click',function(){
    var first=reviewShown;
    reviewShown=Math.min(reviewShown+12,reviewCards.length);
    renderReviews();
    if(reviewCards[first]){
      reviewCards[first].focus({preventScroll:true});
      reviewCards[first].scrollIntoView({block:'nearest'});
    }
  });
  reviewFewer.addEventListener('click',function(){
    reviewShown=6;renderReviews();
    document.getElementById('reviews').scrollIntoView({block:'start'});
    reviewMore.focus({preventScroll:true});
  });

  var lb=document.getElementById('lightbox'), lbi=lb.querySelector('img'), lbClose=lb.querySelector('.lb-close'), lbTrigger=null;
  document.addEventListener('click',function(e){
    var b=e.target.closest('.gallery button[data-full], .review-photos button[data-full]');
    if(!b)return;
    lbTrigger=b;
    lbi.src=b.dataset.full;lbi.alt=b.querySelector('img').alt;
    lb.hidden=false;document.body.classList.add('lightbox-open');
    lbClose.focus({preventScroll:true});
  });
  function closeLightbox(){
    if(lb.hidden)return;
    lb.hidden=true;document.body.classList.remove('lightbox-open');
    lbi.removeAttribute('src');
    if(lbTrigger)lbTrigger.focus({preventScroll:true});
    lbTrigger=null;
  }
  lb.addEventListener('click',function(e){if(e.target!==lbi)closeLightbox();});
  document.addEventListener('keydown',function(e){
    if(lb.hidden)return;
    if(e.key==='Escape')closeLightbox();
    if(e.key==='Tab'){e.preventDefault();lbClose.focus({preventScroll:true});}
  });
})();
