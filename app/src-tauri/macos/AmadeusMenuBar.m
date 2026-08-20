#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>

typedef void (*AmadeusMenuBarCallback)(int action, void *context, double x, double y, double width, double height);

enum {
  AmadeusActionPrevious = 0,
  AmadeusActionTogglePlayback = 1,
  AmadeusActionNext = 2,
  AmadeusActionOpenMiniPlayer = 3,
  AmadeusActionToggleMainWindow = 4,
  AmadeusActionExit = 5,
};

static const CGFloat AmadeusResidentWidth = 220.0;
static const CGFloat AmadeusCompactWidth = 28.0;
static const CGFloat AmadeusMarqueeGap = 48.0;
static const NSTimeInterval AmadeusHoverDelay = 0.08;
static const NSTimeInterval AmadeusLeaveDelay = 0.50;

@class AmadeusStatusController;

@interface AmadeusStatusView : NSView
@property(nonatomic, weak) AmadeusStatusController *controller;
@end

@interface AmadeusStatusController : NSObject
@property(nonatomic, strong) NSStatusItem *statusItem;
@property(nonatomic, strong) AmadeusStatusView *rootView;
@property(nonatomic, strong) NSView *titleClipView;
@property(nonatomic, strong) NSTextField *titleLabel;
@property(nonatomic, strong) NSView *controlsView;
@property(nonatomic, strong) NSButton *previousButton;
@property(nonatomic, strong) NSButton *toggleButton;
@property(nonatomic, strong) NSButton *nextButton;
@property(nonatomic, strong) NSButton *brandButton;
@property(nonatomic, strong) NSMenu *contextMenu;
@property(nonatomic, copy) NSString *displayTitle;
@property(nonatomic) BOOL resident;
@property(nonatomic) BOOL reduceMotion;
@property(nonatomic) BOOL mouseInside;
@property(nonatomic) NSUInteger hoverGeneration;
@property(nonatomic) NSInteger playbackState;
@property(nonatomic) AmadeusMenuBarCallback callback;
@property(nonatomic) void *callbackContext;
- (instancetype)initWithIconData:(NSData *)iconData callback:(AmadeusMenuBarCallback)callback context:(void *)context;
- (void)setResident:(BOOL)resident reduceMotion:(BOOL)reduceMotion;
- (void)updateTitle:(NSString *)title playbackState:(NSInteger)playbackState reduceMotion:(BOOL)reduceMotion;
- (void)mouseDidEnter;
- (void)mouseDidExit;
- (void)openMiniPlayer;
- (void)showContextMenu:(NSEvent *)event;
@end

@implementation AmadeusStatusView
- (void)updateTrackingAreas {
  [super updateTrackingAreas];
  for (NSTrackingArea *area in self.trackingAreas) {
    [self removeTrackingArea:area];
  }
  NSTrackingAreaOptions options = NSTrackingMouseEnteredAndExited | NSTrackingActiveAlways | NSTrackingInVisibleRect;
  [self addTrackingArea:[[NSTrackingArea alloc] initWithRect:NSZeroRect options:options owner:self userInfo:nil]];
}
- (void)mouseEntered:(NSEvent *)event { [self.controller mouseDidEnter]; }
- (void)mouseExited:(NSEvent *)event { [self.controller mouseDidExit]; }
- (void)mouseUp:(NSEvent *)event {
  if (event.buttonNumber == 0 && !self.controller.mouseInside) {
    [self.controller openMiniPlayer];
  }
}
- (void)rightMouseUp:(NSEvent *)event { [self.controller showContextMenu:event]; }
@end

@implementation AmadeusStatusController

- (instancetype)initWithIconData:(NSData *)iconData callback:(AmadeusMenuBarCallback)callback context:(void *)context {
  self = [super init];
  if (!self) return nil;
  _callback = callback;
  _callbackContext = context;
  _displayTitle = @"Amadeus";
  _playbackState = 0;
  _resident = YES;

  _statusItem = [[NSStatusBar systemStatusBar] statusItemWithLength:AmadeusCompactWidth];
  NSStatusBarButton *statusButton = _statusItem.button;
  statusButton.title = @"";
  statusButton.image = nil;

  _rootView = [[AmadeusStatusView alloc] initWithFrame:NSMakeRect(0, 0, AmadeusCompactWidth, NSStatusBar.systemStatusBar.thickness)];
  _rootView.controller = self;
  _rootView.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
  [statusButton addSubview:_rootView];

  _titleClipView = [[NSView alloc] initWithFrame:NSMakeRect(8, 1, 178, 20)];
  _titleClipView.wantsLayer = YES;
  _titleClipView.layer.masksToBounds = YES;
  CAGradientLayer *titleMask = [CAGradientLayer layer];
  titleMask.frame = _titleClipView.bounds;
  titleMask.startPoint = CGPointMake(0.0, 0.5);
  titleMask.endPoint = CGPointMake(1.0, 0.5);
  titleMask.colors = @[
    (__bridge id)[NSColor.clearColor CGColor],
    (__bridge id)[NSColor.blackColor CGColor],
    (__bridge id)[NSColor.blackColor CGColor],
    (__bridge id)[NSColor.clearColor CGColor]
  ];
  // Keep an entire CJK glyph inside each fade edge. Smooth marquee motion will
  // necessarily cross the clip boundary; the wider mask prevents a half glyph
  // from looking like lost text while preserving the continuous two-copy loop.
  titleMask.locations = @[@0.0, @0.16, @0.84, @1.0];
  _titleClipView.layer.mask = titleMask;
  _titleLabel = [NSTextField labelWithString:_displayTitle];
  _titleLabel.font = [NSFont systemFontOfSize:13 weight:NSFontWeightRegular];
  _titleLabel.textColor = NSColor.labelColor;
  _titleLabel.lineBreakMode = NSLineBreakByClipping;
  _titleLabel.frame = NSMakeRect(0, 1, 178, 18);
  _titleLabel.wantsLayer = YES;
  [_titleClipView addSubview:_titleLabel];
  [_rootView addSubview:_titleClipView];

  _controlsView = [[NSView alloc] initWithFrame:NSMakeRect(8, 0, 178, 22)];
  _previousButton = [self symbolButton:@"backward.end.fill" label:@"上一首" action:@selector(previous:)];
  _toggleButton = [self symbolButton:@"play.fill" label:@"播放" action:@selector(togglePlayback:)];
  _nextButton = [self symbolButton:@"forward.end.fill" label:@"下一首" action:@selector(next:)];
  _previousButton.frame = NSMakeRect(51, 0, 28, 22);
  _toggleButton.frame = NSMakeRect(75, 0, 28, 22);
  _nextButton.frame = NSMakeRect(99, 0, 28, 22);
  [_controlsView addSubview:_previousButton];
  [_controlsView addSubview:_toggleButton];
  [_controlsView addSubview:_nextButton];
  _controlsView.hidden = YES;
  [_rootView addSubview:_controlsView];

  NSImage *brandImage = [[NSImage alloc] initWithData:iconData];
  brandImage.template = YES;
  brandImage.size = NSMakeSize(18, 18);
  _brandButton = [NSButton buttonWithImage:brandImage target:self action:@selector(openMiniPlayer:)];
  _brandButton.bordered = NO;
  _brandButton.imagePosition = NSImageOnly;
  _brandButton.toolTip = @"打开 Amadeus 迷你播放器";
  _brandButton.accessibilityLabel = @"打开 Amadeus 迷你播放器";
  _brandButton.frame = NSMakeRect(194, 1, 22, 20);
  [_rootView addSubview:_brandButton];

  [self buildContextMenu];
  [self setResident:NO reduceMotion:NO];
  return self;
}

- (NSButton *)symbolButton:(NSString *)symbol label:(NSString *)label action:(SEL)action {
  NSImage *image = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:label];
  NSButton *button = [NSButton buttonWithImage:image target:self action:action];
  button.bordered = NO;
  button.imagePosition = NSImageOnly;
  button.toolTip = label;
  button.accessibilityLabel = label;
  return button;
}

- (void)buildContextMenu {
  _contextMenu = [[NSMenu alloc] initWithTitle:@"Amadeus"];
  [self addMenuItem:@"显示/隐藏主窗口" action:@selector(toggleMainWindow:)];
  [_contextMenu addItem:NSMenuItem.separatorItem];
  [self addMenuItem:@"上一首" action:@selector(previous:)];
  [self addMenuItem:@"播放/暂停" action:@selector(togglePlayback:)];
  [self addMenuItem:@"下一首" action:@selector(next:)];
  [_contextMenu addItem:NSMenuItem.separatorItem];
  [self addMenuItem:@"退出 Amadeus" action:@selector(exitApp:)];
}

- (void)addMenuItem:(NSString *)title action:(SEL)action {
  NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:title action:action keyEquivalent:@""];
  item.target = self;
  [_contextMenu addItem:item];
}

- (void)setResident:(BOOL)resident reduceMotion:(BOOL)reduceMotion {
  if (_resident == resident && _reduceMotion == reduceMotion) return;
  _resident = resident;
  _reduceMotion = reduceMotion;
  _mouseInside = NO;
  _hoverGeneration += 1;
  _statusItem.length = resident ? AmadeusResidentWidth : AmadeusCompactWidth;
  _rootView.frame = NSMakeRect(0, 0, _statusItem.length, NSStatusBar.systemStatusBar.thickness);
  _titleClipView.hidden = !resident;
  _controlsView.hidden = YES;
  _brandButton.frame = resident ? NSMakeRect(194, 1, 22, 20) : NSMakeRect(3, 1, 22, 20);
  _brandButton.target = resident ? nil : self;
  _brandButton.action = resident ? NULL : @selector(openMiniPlayer:);
  _brandButton.toolTip = resident ? @"Amadeus" : @"打开 Amadeus 迷你播放器";
  _brandButton.accessibilityLabel = resident ? @"Amadeus" : @"打开 Amadeus 迷你播放器";
  [self restartMarquee];
}

- (void)updateTitle:(NSString *)title playbackState:(NSInteger)playbackState reduceMotion:(BOOL)reduceMotion {
  _displayTitle = title.length ? title : @"Amadeus";
  _playbackState = playbackState;
  _reduceMotion = reduceMotion;
  NSString *toggleSymbol = playbackState == 2 ? @"pause.fill" : @"play.fill";
  NSString *toggleLabel = playbackState == 2 ? @"暂停" : @"播放";
  _toggleButton.image = [NSImage imageWithSystemSymbolName:toggleSymbol accessibilityDescription:toggleLabel];
  _toggleButton.toolTip = toggleLabel;
  _toggleButton.accessibilityLabel = toggleLabel;
  [self restartMarquee];
}

- (void)restartMarquee {
  [_titleLabel.layer removeAllAnimations];
  _titleLabel.lineBreakMode = _reduceMotion ? NSLineBreakByTruncatingTail : NSLineBreakByClipping;
  if (!_resident) return;
  NSDictionary *attributes = @{
    NSFontAttributeName: _titleLabel.font,
    NSForegroundColorAttributeName: NSColor.labelColor
  };
  CGFloat textWidth = ceil([_displayTitle sizeWithAttributes:attributes].width);
  CGFloat clipWidth = NSWidth(_titleClipView.bounds);
  if (_reduceMotion) {
    _titleLabel.stringValue = _displayTitle;
    _titleLabel.frame = NSMakeRect(0, 1, clipWidth, 18);
    return;
  }
  NSString *marquee = [NSString stringWithFormat:@"%@ %@", _displayTitle, _displayTitle];
  NSMutableAttributedString *attributed = [[NSMutableAttributedString alloc] initWithString:marquee attributes:attributes];
  NSRange separator = NSMakeRange(_displayTitle.length, 1);
  CGFloat separatorWidth = ceil([@" " sizeWithAttributes:attributes].width);
  [attributed addAttribute:NSKernAttributeName value:@(MAX(0.0, AmadeusMarqueeGap - separatorWidth)) range:separator];
  CGFloat cycleWidth = textWidth + AmadeusMarqueeGap;
  CGFloat marqueeWidth = ceil([attributed size].width) + 4.0;
  _titleLabel.attributedStringValue = attributed;
  _titleLabel.frame = NSMakeRect(0, 1, marqueeWidth, 18);
  NSTimeInterval travel = MAX(1.0, cycleWidth / 30.0);
  CABasicAnimation *animation = [CABasicAnimation animationWithKeyPath:@"transform.translation.x"];
  animation.fromValue = @0.0;
  animation.toValue = @(-cycleWidth);
  animation.duration = travel;
  animation.repeatCount = HUGE_VALF;
  animation.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionLinear];
  [_titleLabel.layer addAnimation:animation forKey:@"amadeus.marquee"];
}

- (void)mouseDidEnter {
  if (!_resident) return;
  _mouseInside = YES;
  NSUInteger generation = ++_hoverGeneration;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(AmadeusHoverDelay * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    if (self.mouseInside && self.hoverGeneration == generation) {
      self.titleClipView.hidden = YES;
      self.controlsView.hidden = NO;
    }
  });
}

- (void)mouseDidExit {
  if (!_resident) return;
  _mouseInside = NO;
  NSUInteger generation = ++_hoverGeneration;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(AmadeusLeaveDelay * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    if (!self.mouseInside && self.hoverGeneration == generation) {
      self.controlsView.hidden = YES;
      self.titleClipView.hidden = NO;
      [self restartMarquee];
    }
  });
}

- (void)emitAction:(int)action {
  if (!_callback) return;
  NSRect frame = _statusItem.button.window.frame;
  NSScreen *mainScreen = NSScreen.mainScreen;
  CGFloat top = NSHeight(mainScreen.frame) - NSMaxY(frame);
  _callback(action, _callbackContext, NSMinX(frame), top, NSWidth(frame), NSHeight(frame));
}

- (void)openMiniPlayer { [self emitAction:AmadeusActionOpenMiniPlayer]; }
- (void)showContextMenu:(NSEvent *)event { [NSMenu popUpContextMenu:_contextMenu withEvent:event forView:_rootView]; }
- (void)previous:(id)sender { [self emitAction:AmadeusActionPrevious]; }
- (void)togglePlayback:(id)sender { [self emitAction:AmadeusActionTogglePlayback]; }
- (void)next:(id)sender { [self emitAction:AmadeusActionNext]; }
- (void)openMiniPlayer:(id)sender { [self openMiniPlayer]; }
- (void)toggleMainWindow:(id)sender { [self emitAction:AmadeusActionToggleMainWindow]; }
- (void)exitApp:(id)sender { [self emitAction:AmadeusActionExit]; }

@end

void *amadeus_menu_bar_create(const unsigned char *iconBytes, size_t iconLength, AmadeusMenuBarCallback callback, void *context) {
  NSData *iconData = [NSData dataWithBytes:iconBytes length:iconLength];
  AmadeusStatusController *controller = [[AmadeusStatusController alloc] initWithIconData:iconData callback:callback context:context];
  return (__bridge_retained void *)controller;
}

void amadeus_menu_bar_destroy(void *handle) {
  if (!handle) return;
  AmadeusStatusController *controller = (__bridge_transfer AmadeusStatusController *)handle;
  [[NSStatusBar systemStatusBar] removeStatusItem:controller.statusItem];
}

void amadeus_menu_bar_configure(void *handle, bool resident, bool reduceMotion) {
  AmadeusStatusController *controller = (__bridge AmadeusStatusController *)handle;
  [controller setResident:resident reduceMotion:reduceMotion];
}

void amadeus_menu_bar_update(void *handle, const char *title, int playbackState, bool reduceMotion) {
  AmadeusStatusController *controller = (__bridge AmadeusStatusController *)handle;
  NSString *value = title ? [NSString stringWithUTF8String:title] : @"Amadeus";
  [controller updateTitle:value playbackState:playbackState reduceMotion:reduceMotion];
}
